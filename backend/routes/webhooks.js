const crypto = require('crypto');
const express = require('express');
const Order = require('../models/order');
const { sendOrderConfirmationEmail } = require('../services/emailService');
const { enqueueOrRun } = require('../services/queueService');

const SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * Verifies Stripe webhook HMAC-SHA256 signature using constant-time comparison.
 */
function verifyStripeWebhookSignature(rawBody, signatureHeader, secret) {
  if (!rawBody || !signatureHeader || !secret) {
    return false;
  }

  const parts = String(signatureHeader)
    .split(',')
    .map(segment => segment.trim().split('='))
    .reduce(
      (acc, [key, value]) => {
        if (key === 't') acc.timestamp = Number(value);
        if (key === 'v1' && value) acc.signatures.push(value);
        return acc;
      },
      { timestamp: null, signatures: [] }
    );

  if (!Number.isFinite(parts.timestamp) || !parts.signatures.length) {
    return false;
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - parts.timestamp);
  if (ageSeconds > SIGNATURE_TOLERANCE_SECONDS) {
    return false;
  }

  const payload = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const signedPayload = `${parts.timestamp}.${payload}`;
  const expectedHex = crypto.createHmac('sha256', secret).update(signedPayload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');

  return parts.signatures.some(sig => {
    try {
      const candidateBuf = Buffer.from(sig, 'hex');
      return candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf);
    } catch (_err) {
      return false;
    }
  });
}

async function handleStripeEvent(event) {
  if (!event || !event.type || !event.data?.object) {
    return { handled: false, reason: 'Malformed event payload' };
  }

  const obj = event.data.object;
  const paymentIntentId = obj.payment_intent || obj.id;
  if (!paymentIntentId) {
    return { handled: false, reason: 'No paymentIntentId in event' };
  }

  const order = await Order.findOne({ paymentIntentId });
  if (!order) {
    return { handled: true, ignored: true, reason: 'Order not yet recorded' };
  }

  switch (event.type) {
    case 'payment_intent.succeeded': {
      order.paymentStatus = 'paid';
      order.paymentFailureReason = undefined;
      order.ensureInitialStatus();
      order.advanceStatus('PAYMENT_VERIFIED');
      order.markModified('statusHistory');
      await order.save();
      enqueueOrRun(
        'emails',
        'order-confirmation',
        { order: typeof order.toObject === 'function' ? order.toObject() : order },
        data => sendOrderConfirmationEmail(data)
      ).catch(() => null);
      return { handled: true, orderNumber: order.orderNumber, status: order.paymentStatus };
    }
    case 'payment_intent.payment_failed': {
      if (order.paymentStatus !== 'paid') {
        order.paymentStatus = 'failed';
        order.paymentFailureReason = obj.last_payment_error?.message || 'Payment authorization failed';
        await order.save();
      }
      return { handled: true, orderNumber: order.orderNumber, status: order.paymentStatus };
    }
    case 'charge.refunded': {
      order.paymentStatus = 'refunded';
      await order.save();
      return { handled: true, orderNumber: order.orderNumber, status: order.paymentStatus };
    }
    default:
      return { handled: true, ignored: true, type: event.type };
  }
}

const stripeWebhookHandler = async (req, res) => {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(503).json({ error: 'Stripe webhook secret is not configured.' });
  }

  const signature = req.headers['stripe-signature'];
  const rawBody = Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body || {});

  if (!verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
    return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
  }

  let event;
  try {
    event = Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString('utf8')) : req.body;
  } catch (_err) {
    return res.status(400).json({ error: 'Invalid webhook JSON payload.' });
  }

  try {
    const result = await handleStripeEvent(event);
    return res.json({ received: true, ...result });
  } catch (err) {
    console.error('Stripe webhook processing error:', err);
    return res.status(500).json({ error: 'Failed to process Stripe webhook.' });
  }
};

const router = express.Router();
router.post('/stripe', express.raw({ type: 'application/json' }), stripeWebhookHandler);

module.exports = {
  router,
  stripeWebhookHandler,
  verifyStripeWebhookSignature,
  handleStripeEvent,
};
