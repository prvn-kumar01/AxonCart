const express = require('express');
const Product = require('../models/product');
const Order = require('../models/order');
const AiTelemetry = require('../models/aiTelemetry');
const groqService = require('../services/groqService');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/overview', async (_req, res) => {
  try {
    const [
      totalProducts,
      lowStockProducts,
      outOfStockCount,
      totalOrders,
      recentOrders,
      revenueAgg,
      aiAgg,
      topQueriesAgg,
      zeroResultQueriesAgg,
      conversionAgg,
    ] = await Promise.all([
      Product.countDocuments(),
      Product.find({ stock: { $lte: 5 } }).sort({ stock: 1 }).limit(15).select('name category price stock brand').lean(),
      Product.countDocuments({ stock: { $lte: 0 } }),
      Order.countDocuments(),
      Order.find().sort({ createdAt: -1 }).limit(15).lean(),
      Order.aggregate([
        { $match: { paymentStatus: { $in: ['paid', 'demo_authorized'] } } },
        { $group: { _id: null, revenue: { $sum: '$total' } } },
      ]),
      AiTelemetry.aggregate([
        { $match: { feature: { $nin: ['search', 'conversion'] } } },
        {
          $group: {
            _id: '$feature',
            count: { $sum: 1 },
            avgLatencyMs: { $avg: '$latencyMs' },
            fallbackCount: { $sum: { $cond: ['$fallback', 1, 0] } },
          },
        },
        { $sort: { count: -1 } },
      ]),
      AiTelemetry.aggregate([
        { $match: { feature: 'search', query: { $ne: '' } } },
        {
          $group: {
            _id: { $toLower: '$query' },
            count: { $sum: 1 },
            zeroResultsCount: { $sum: { $cond: ['$zeroResults', 1, 0] } },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
      AiTelemetry.aggregate([
        { $match: { feature: 'search', zeroResults: true, query: { $ne: '' } } },
        { $group: { _id: { $toLower: '$query' }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      AiTelemetry.aggregate([
        { $match: { feature: 'conversion' } },
        { $group: { _id: '$conversionType', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    const totalAiRequests = aiAgg.reduce((sum, entry) => sum + entry.count, 0);
    const totalFallbacks = aiAgg.reduce((sum, entry) => sum + entry.fallbackCount, 0);
    const weightedLatency =
      totalAiRequests > 0
        ? Math.round(aiAgg.reduce((sum, entry) => sum + (entry.avgLatencyMs || 0) * entry.count, 0) / totalAiRequests)
        : 0;

    return res.json({
      inventory: {
        totalProducts,
        outOfStockCount,
        lowStockCount: lowStockProducts.length,
        lowStockProducts: lowStockProducts.map(p => ({ ...p, id: String(p._id) })),
      },
      orders: {
        totalOrders,
        revenue: Math.round((revenueAgg[0]?.revenue || 0) * 100) / 100,
        recentOrders: recentOrders.map(o => ({
          orderNumber: o.orderNumber,
          email: o.email,
          name: o.name,
          total: o.total,
          paymentStatus: o.paymentStatus,
          currentStatus: o.statusHistory?.[o.statusHistory.length - 1] || null,
          statusFlow: Order.STATUS_FLOW,
          createdAt: o.createdAt,
        })),
      },
      aiInsights: {
        totalAiRequests,
        avgLatencyMs: weightedLatency,
        fallbackRatePct: totalAiRequests > 0 ? Math.round((totalFallbacks / totalAiRequests) * 1000) / 10 : 0,
        featureBreakdown: aiAgg.map(item => ({
          feature: item._id,
          count: item.count,
          avgLatencyMs: Math.round(item.avgLatencyMs || 0),
          fallbackCount: item.fallbackCount,
        })),
        topSearchQueries: topQueriesAgg.map(q => ({
          query: q._id,
          count: q.count,
          zeroResultsCount: q.zeroResultsCount,
        })),
        zeroResultQueries: zeroResultQueriesAgg.map(q => ({
          query: q._id,
          count: q.count,
        })),
        conversions: conversionAgg.map(c => ({
          type: c._id || 'assistant_add',
          count: c.count,
        })),
      },
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    return res.status(500).json({ error: 'Unable to load admin operations overview.' });
  }
});

router.post('/seo-preview', async (req, res) => {
  try {
    const { name = '', description = '', category = 'electronics' } = req.body || {};
    if (!String(name).trim() || !String(description).trim()) {
      return res.status(400).json({ error: 'Product name and description are required.' });
    }

    const aiBlurb =
      typeof groqService.generateSeoDescription === 'function'
        ? await groqService.generateSeoDescription(name, description, category)
        : null;

    const seoBlurb =
      aiBlurb ||
      `${String(name).trim()} elevates your ${String(category).trim()} workflow with reliable everyday performance. ${String(description).trim().slice(0, 140)}`;

    return res.json({
      seoBlurb,
      usedAi: Boolean(aiBlurb),
    });
  } catch (err) {
    console.error('Admin SEO preview error:', err);
    return res.status(500).json({ error: 'Unable to generate SEO preview.' });
  }
});

module.exports = router;
