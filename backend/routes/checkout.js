const express = require('express');
const { randomInt } = require('crypto');
const axios = require('axios');
const mongoose = require('mongoose');
const Product = require('../models/product');
const Order = require('../models/order');
const { optionalAuth } = require('../middleware/auth');
const { inferDeviceRole, checkDeterministicCompatibility } = require('../utils/catalogSpecs');
const { sendOrderConfirmationEmail } = require('../services/emailService');
const { enqueueOrRun } = require('../services/queueService');

const router = express.Router();

const STATUS_FLOW = Order.STATUS_FLOW || [];
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BUNDLE_DISCOUNT_RATE = 0.08;
const BUNDLE_MAX_DISCOUNT = 150;
const BUNDLE_MIN_SUBTOTAL = 100;

async function generateOrderNumber() {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = `FE-${randomInt(100000, 999999)}`;
    // eslint-disable-next-line no-await-in-loop
    const exists = await Order.exists({ orderNumber: candidate });
    if (!exists) {
      return candidate;
    }
  }
  return `FE-${Date.now()}`;
}

function normalizeAndValidateItems(items) {
  if (!Array.isArray(items) || !items.length) {
    return { error: 'Missing required fields' };
  }

  const merged = new Map();
  for (const item of items) {
    const productId = item?.productId || item?.id;
    const rawQty = item?.quantity === undefined ? 1 : Number(item.quantity);
    if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 50) {
      return { error: 'Quantity must be a positive integer between 1 and 50.' };
    }
    if (!productId || !mongoose.Types.ObjectId.isValid(String(productId))) {
      return { error: 'Invalid product reference in order payload.' };
    }
    const key = String(productId);
    merged.set(key, (merged.get(key) || 0) + rawQty);
  }

  return {
    items: Array.from(merged.entries()).map(([productId, quantity]) => ({ productId, quantity })),
  };
}

async function verifyStripePaymentIntent(paymentIntentId, expectedAmountCents) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) return { skipped: true };

  const { data } = await axios.get(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
    timeout: 10000,
  });

  if (data.status !== 'succeeded') {
    return { valid: false, reason: `Payment status is ${data.status}, expected succeeded.` };
  }
  if (typeof data.amount_received === 'number' && data.amount_received < expectedAmountCents) {
    return { valid: false, reason: 'Captured payment amount does not match order total.' };
  }
  return { valid: true, paymentIntent: data };
}

async function reserveInventoryAtomically(normalizedItems) {
  const reserved = [];
  for (const item of normalizedItems) {
    // eslint-disable-next-line no-await-in-loop
    const updated = await Product.findOneAndUpdate(
      { _id: item.productId, stock: { $gte: item.quantity } },
      { $inc: { stock: -item.quantity } },
      { new: true }
    );
    if (!updated) {
      // Compensating rollback for previously reserved items
      for (const prev of reserved) {
        // eslint-disable-next-line no-await-in-loop
        await Product.updateOne({ _id: prev.productId }, { $inc: { stock: prev.quantity } });
      }
      return { ok: false, failedProductId: item.productId };
    }
    reserved.push(item);
  }
  return { ok: true, reserved };
}

async function releaseInventory(reservedItems) {
  for (const item of reservedItems) {
    // eslint-disable-next-line no-await-in-loop
    await Product.updateOne({ _id: item.productId }, { $inc: { stock: item.quantity } });
  }
}

function resolveIdempotencyKey(req) {
  const raw = req.headers?.['idempotency-key'] || req.body?.idempotencyKey;
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 128);
  return trimmed || undefined;
}

function calculateDynamicBundleQuote(normalizedItems, productMap) {
  let subtotal = 0;
  const roles = new Set();

  for (const item of normalizedItems) {
    const product = productMap.get(item.productId);
    if (!product) continue;
    subtotal += Number(product.price || 0) * item.quantity;
    const role = inferDeviceRole(product);
    if (role && role !== 'other') {
      roles.add(role);
    }
  }

  subtotal = Math.round(subtotal * 100) / 100;
  const eligibleForBundle = roles.size >= 2 && subtotal >= BUNDLE_MIN_SUBTOTAL;
  const discountAmount = eligibleForBundle
    ? Math.min(BUNDLE_MAX_DISCOUNT, Math.round(subtotal * BUNDLE_DISCOUNT_RATE * 100) / 100)
    : 0;
  const total = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);

  return {
    subtotal,
    discountAmount,
    appliedPromo: eligibleForBundle ? 'SETUP_BUNDLE_8' : null,
    eligibleForBundle,
    distinctRolesCount: roles.size,
    total,
  };
}

/**
 * @swagger
 * /api/checkout/quote:
 *   post:
 *     summary: Compute authoritative bundle quote & companion upsell suggestion
 *     tags: [Orders]
 */
router.post('/quote', async (req, res) => {
  try {
    const parsed = normalizeAndValidateItems(req.body?.items);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const productIds = parsed.items.map(i => i.productId);
    const products = await Product.find({ _id: { $in: productIds } }).lean();
    if (!products.length) {
      return res.status(400).json({ error: 'One or more products are no longer available.' });
    }

    const productMap = new Map(products.map(p => [String(p._id), p]));
    const quote = calculateDynamicBundleQuote(parsed.items, productMap);

    let suggestedCompanion = null;
    if (!quote.eligibleForBundle && quote.subtotal > 0) {
      const compat = checkDeterministicCompatibility(products, []);
      const targetRoles = compat.suggestedRoles?.length ? compat.suggestedRoles : ['audio'];
      const candidateQuery = Product.find({
        _id: { $nin: productIds },
        stock: { $gt: 0 },
      });
      const candidates =
        candidateQuery && typeof candidateQuery.sort === 'function'
          ? await candidateQuery.sort({ rating: -1, numReviews: -1 }).limit(20).lean().catch(() => [])
          : [];

      const match =
        candidates.find(c => targetRoles.includes(inferDeviceRole(c))) ||
        candidates.find(c => inferDeviceRole(c) !== inferDeviceRole(products[0]));

      if (match) {
        const potentialSubtotal = quote.subtotal + match.price;
        const potentialDiscount = Math.min(BUNDLE_MAX_DISCOUNT, Math.round(potentialSubtotal * BUNDLE_DISCOUNT_RATE * 100) / 100);
        suggestedCompanion = {
          id: String(match._id),
          _id: String(match._id),
          name: match.name,
          price: match.price,
          category: match.category,
          image: match.image,
          stock: match.stock,
          deviceRole: inferDeviceRole(match),
          projectedSavings: potentialDiscount,
        };
      }
    }

    return res.json({
      ...quote,
      suggestedCompanion,
    });
  } catch (error) {
    console.error('Error computing checkout quote:', error);
    return res.status(500).json({ error: 'Unable to calculate bundle quote right now.' });
  }
});

/**
 * @swagger
 * /api/checkout/config:
 *   get:
 *     summary: Return public payment provider configuration
 *     tags: [Orders]
 */
router.get('/config', (_req, res) => {
  res.json({
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || null,
  });
});

/**
 * @swagger
 * /api/checkout/create-payment-intent:
 *   post:
 *     summary: Create a Stripe PaymentIntent computed from authoritative DB prices
 *     tags: [Orders]
 */
router.post('/create-payment-intent', optionalAuth, async (req, res) => {
  try {
    if (!process.env.STRIPE_SECRET_KEY) {
      return res.status(503).json({
        error: 'Stripe payments are not configured on this server. Set STRIPE_SECRET_KEY to enable live payments.',
      });
    }

    const parsed = normalizeAndValidateItems(req.body?.items);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }

    const productIds = parsed.items.map(item => item.productId);
    const products = await Product.find({ _id: { $in: productIds } }).lean();
    if (products.length !== productIds.length) {
      return res.status(400).json({ error: 'One or more products are no longer available.' });
    }

    const productMap = new Map(products.map(p => [String(p._id), p]));
    for (const item of parsed.items) {
      const product = productMap.get(item.productId);
      if (typeof product.stock === 'number' && product.stock < item.quantity) {
        return res.status(409).json({ error: `Insufficient stock for ${product.name}.` });
      }
    }

    const quote = calculateDynamicBundleQuote(parsed.items, productMap);
    const totalAmount = quote.total;
    const amountCents = Math.round(totalAmount * 100);
    if (amountCents < 50) {
      return res.status(400).json({ error: 'Order total must be at least $0.50.' });
    }

    const params = new URLSearchParams({
      amount: String(amountCents),
      currency: 'usd',
      'automatic_payment_methods[enabled]': 'true',
    });

    const stripeHeaders = {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    const idempotencyKey = resolveIdempotencyKey(req);
    if (idempotencyKey) {
      stripeHeaders['Idempotency-Key'] = idempotencyKey;
    }

    const { data } = await axios.post('https://api.stripe.com/v1/payment_intents', params.toString(), {
      headers: stripeHeaders,
      timeout: 10000,
    });

    return res.json({
      clientSecret: data.client_secret,
      paymentIntentId: data.id,
      amount: totalAmount,
      currency: data.currency,
    });
  } catch (error) {
    console.error('Error creating Stripe PaymentIntent:', error?.response?.data || error.message);
    return res.status(500).json({ error: 'Unable to initialize payment right now.' });
  }
});

/**
 * @swagger
 * /api/checkout/create-order:
 *   post:
 *     summary: Create a new order with atomic stock reservation
 *     tags: [Orders]
 */
router.post('/create-order', optionalAuth, async (req, res) => {
  let reservedItems = [];
  const idempotencyKey = resolveIdempotencyKey(req);

  try {
    const { items, name, email, shippingAddress, paymentIntentId, cardNumber, cardName, expiry, cvc } = req.body || {};

    if (idempotencyKey) {
      const existingOrder = await Order.findOne({ idempotencyKey });
      if (existingOrder) {
        return res.status(200).json({
          message: 'Order already created.',
          deduplicated: true,
          orderNumber: existingOrder.orderNumber,
          paymentStatus: existingOrder.paymentStatus,
          estimatedDelivery: existingOrder.estimatedDelivery,
          statusHistory: existingOrder.statusHistory,
          statusFlow: STATUS_FLOW,
          items: existingOrder.items,
          total: existingOrder.total,
        });
      }
    }

    const stripeEnabled = Boolean(process.env.STRIPE_SECRET_KEY);
    const hasCardFallback = Boolean(cardNumber && cardName && expiry && cvc);

    if (!Array.isArray(items) || !items.length || !name || !email || !shippingAddress || (!paymentIntentId && !hasCardFallback)) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const trimmedEmail = String(email).trim();
    const trimmedName = String(name).trim();
    const trimmedAddress = String(shippingAddress).trim();

    if (!trimmedName || !trimmedAddress) {
      return res.status(400).json({ error: 'Name and shipping address are required.' });
    }

    if (!emailRegex.test(trimmedEmail)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    if (stripeEnabled && !paymentIntentId) {
      return res.status(400).json({ error: 'Verified paymentIntentId is required when Stripe is enabled.' });
    }

    if (!paymentIntentId) {
      const sanitizedCardNumber = String(cardNumber).replace(/\s+/g, '');
      const sanitizedExpiry = String(expiry).trim();
      const sanitizedCvc = String(cvc).trim();
      const trimmedCardName = String(cardName).trim();

      if (!trimmedCardName) {
        return res.status(400).json({ error: 'Name on card is required.' });
      }
      if (!/^\d{12,16}$/.test(sanitizedCardNumber)) {
        return res.status(400).json({ error: 'Invalid card number' });
      }
      if (!/^(0[1-9]|1[0-2])\/(?:\d{2}|\d{4})$/.test(sanitizedExpiry)) {
        return res.status(400).json({ error: 'Invalid expiry date' });
      }
      if (!/^\d{3,4}$/.test(sanitizedCvc)) {
        return res.status(400).json({ error: 'Invalid CVC' });
      }
    }

    const parsed = normalizeAndValidateItems(items);
    if (parsed.error) {
      return res.status(400).json({ error: parsed.error });
    }
    const normalizedItems = parsed.items;

    const productIds = normalizedItems.map(item => item.productId);
    const products = await Product.find({ _id: { $in: productIds } }).lean();

    if (products.length !== productIds.length) {
      return res.status(400).json({ error: 'One or more products are no longer available.' });
    }

    const productMap = new Map(products.map(product => [String(product._id), product]));

    const orderItems = normalizedItems.map(item => {
      const product = productMap.get(item.productId);
      return {
        productId: product._id,
        name: product.name,
        price: product.price,
        quantity: item.quantity,
        image: product.image,
      };
    });

    const quote = calculateDynamicBundleQuote(normalizedItems, productMap);
    const orderTotal = quote.total;

    let paymentProvider = 'demo';
    let paymentStatus = 'demo_authorized';
    if (stripeEnabled && paymentIntentId) {
      const existingOrder = await Order.exists({ paymentIntentId });
      if (existingOrder) {
        return res.status(409).json({ error: 'This payment has already been used for an order.' });
      }
      const verification = await verifyStripePaymentIntent(paymentIntentId, Math.round(orderTotal * 100));
      if (!verification.valid) {
        return res.status(402).json({ error: verification.reason || 'Payment verification failed.' });
      }
      paymentProvider = 'stripe';
      paymentStatus = 'paid';
    }

    // Reserve stock atomically before creating order
    const reservation = await reserveInventoryAtomically(normalizedItems);
    if (!reservation.ok) {
      const failedProduct = productMap.get(reservation.failedProductId);
      return res.status(409).json({
        error: `Insufficient stock for ${failedProduct?.name || 'selected item'}.`,
      });
    }
    reservedItems = reservation.reserved;

    const orderNumber = await generateOrderNumber();
    const estimatedDelivery = new Date(Date.now() + randomInt(2, 6) * 24 * 60 * 60 * 1000);

    const order = new Order({
      orderNumber,
      userId: req.user?.id || null,
      email: trimmedEmail.toLowerCase(),
      name: trimmedName,
      shippingAddress: trimmedAddress,
      items: orderItems,
      subtotal: quote.subtotal,
      discountAmount: quote.discountAmount,
      appliedPromo: quote.appliedPromo,
      total: orderTotal,
      paymentProvider,
      paymentStatus,
      paymentIntentId: paymentIntentId || undefined,
      idempotencyKey,
      estimatedDelivery,
    });

    order.ensureInitialStatus();
    if (paymentStatus === 'paid') {
      order.advanceStatus('PAYMENT_VERIFIED');
    }

    await order.save();

    enqueueOrRun(
      'emails',
      'order-confirmation',
      { order: typeof order.toObject === 'function' ? order.toObject() : order },
      data => sendOrderConfirmationEmail(data)
    ).catch(() => null);

    return res.status(201).json({
      message: 'Order created successfully!',
      orderNumber,
      paymentStatus: order.paymentStatus,
      estimatedDelivery,
      statusHistory: order.statusHistory,
      statusFlow: STATUS_FLOW,
      items: orderItems,
      subtotal: quote.subtotal,
      discountAmount: quote.discountAmount,
      appliedPromo: quote.appliedPromo,
      total: orderTotal,
    });
  } catch (error) {
    if (reservedItems.length) {
      await releaseInventory(reservedItems).catch(rollbackErr => {
        console.error('Inventory rollback failed:', rollbackErr);
      });
    }
    if (error?.code === 11000 && idempotencyKey) {
      const winningOrder = await Order.findOne({ idempotencyKey }).catch(() => null);
      if (winningOrder) {
        return res.status(200).json({
          message: 'Order already created.',
          deduplicated: true,
          orderNumber: winningOrder.orderNumber,
          paymentStatus: winningOrder.paymentStatus,
          estimatedDelivery: winningOrder.estimatedDelivery,
          statusHistory: winningOrder.statusHistory,
          statusFlow: STATUS_FLOW,
          items: winningOrder.items,
          total: winningOrder.total,
        });
      }
    }
    console.error('Error creating order:', error);
    return res.status(500).json({ error: 'Failed to create order' });
  }
});

module.exports = router;
