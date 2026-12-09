const express = require('express');
const Order = require('../models/order');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { sendOrderStatusUpdateEmail } = require('../services/emailService');
const { enqueueOrRun } = require('../services/queueService');

const router = express.Router();
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

router.get('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const [orders, total] = await Promise.all([
      Order.find().sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Order.countDocuments(),
    ]);

    return res.json({
      orders: orders.map(order => ({
        orderNumber: order.orderNumber,
        email: order.email,
        name: order.name,
        items: order.items,
        total: order.total,
        paymentStatus: order.paymentStatus,
        currentStatus: order.statusHistory?.[order.statusHistory.length - 1] || null,
        statusHistory: order.statusHistory,
        statusFlow: Order.STATUS_FLOW,
        estimatedDelivery: order.estimatedDelivery,
        createdAt: order.createdAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 0 },
    });
  } catch (error) {
    console.error('Error loading admin orders:', error);
    return res.status(500).json({ error: 'Unable to load orders right now.' });
  }
});

/**
 * @swagger
 * /api/orders/my-orders:
 *   get:
 *     summary: Get orders for the authenticated user
 *     tags: [Orders]
 */
router.get('/my-orders', requireAuth, async (req, res) => {
  try {
    const filter = req.user.email
      ? { $or: [{ userId: req.user.id }, { email: String(req.user.email).toLowerCase() }] }
      : { userId: req.user.id };

    const orders = await Order.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({
      orders: orders.map(order => ({
        orderNumber: order.orderNumber,
        email: order.email || req.user.email || '',
        items: order.items,
        total: order.total,
        paymentStatus: order.paymentStatus,
        currentStatus: order.statusHistory?.[order.statusHistory.length - 1] || null,
        statusHistory: order.statusHistory,
        estimatedDelivery: order.estimatedDelivery,
        createdAt: order.createdAt,
      })),
    });
  } catch (error) {
    console.error('Error fetching user orders:', error);
    return res.status(500).json({ error: 'Unable to load orders right now.' });
  }
});

/**
 * @swagger
 * /api/orders/track:
 *   post:
 *     summary: Get the deterministic persisted status of an order
 *     tags: [Orders]
 */
router.post('/track', async (req, res) => {
  try {
    const { orderNumber, email } = req.body || {};

    if (!orderNumber || !email) {
      return res.status(400).json({ error: 'Order number and email are required.' });
    }

    const normalizedOrderNumber = String(orderNumber).trim().toUpperCase();
    const normalizedEmail = String(email).trim().toLowerCase();

    if (!normalizedOrderNumber.startsWith('FE-')) {
      return res.status(400).json({ error: 'Invalid order number format.' });
    }

    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Invalid email format.' });
    }

    const order = await Order.findOne({ orderNumber: normalizedOrderNumber, email: normalizedEmail });

    if (!order) {
      return res.status(404).json({ error: 'Order not found. Double-check your email and order number.' });
    }

    order.ensureInitialStatus();
    if (order.isModified()) {
      await order.save();
    }

    return res.json({
      orderNumber: order.orderNumber,
      email: order.email,
      paymentStatus: order.paymentStatus,
      currentStatus: order.statusHistory[order.statusHistory.length - 1],
      statusHistory: order.statusHistory,
      statusFlow: Order.STATUS_FLOW,
      total: order.total,
      items: order.items,
      estimatedDelivery: order.estimatedDelivery,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    });
  } catch (error) {
    console.error('Error tracking order:', error);
    return res.status(500).json({ error: 'Unable to fetch order status right now.' });
  }
});

/**
 * @swagger
 * /api/orders/{orderNumber}/status:
 *   patch:
 *     summary: Advance an order to the next or specified fulfillment status (Admin only)
 *     tags: [Orders]
 */
router.patch('/:orderNumber/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    const orderNumber = String(req.params.orderNumber || '').trim().toUpperCase();
    const { statusCode } = req.body || {};

    const order = await Order.findOne({ orderNumber });
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    order.ensureInitialStatus();
    const updated = order.advanceStatus(statusCode);
    if (!updated) {
      return res.status(400).json({ error: 'Unable to advance order status (already final or invalid target code).' });
    }

    order.markModified('statusHistory');
    await order.save();

    const currentStatus = order.statusHistory[order.statusHistory.length - 1];
    enqueueOrRun(
      'emails',
      'order-status',
      { order: typeof order.toObject === 'function' ? order.toObject() : order, status: currentStatus },
      data => sendOrderStatusUpdateEmail(data)
    ).catch(() => null);

    return res.json({
      orderNumber: order.orderNumber,
      currentStatus,
      statusHistory: order.statusHistory,
    });
  } catch (error) {
    console.error('Error updating order status:', error);
    return res.status(500).json({ error: 'Unable to update order status.' });
  }
});

module.exports = router;
