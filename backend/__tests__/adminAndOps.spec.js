const express = require('express');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../models/product');
jest.mock('../models/order');
jest.mock('../models/aiTelemetry');
jest.mock('../scripts/aiGroundingEval', () => ({
  runGroundingEvals: jest.fn(),
}));
jest.mock('../services/groqService', () => ({
  generateSeoDescription: jest.fn(),
  shoppingAssistantReply: jest.fn(),
  compareProductsWithAi: jest.fn(),
  buildSetupLoadout: jest.fn(),
  explainSetupCompatibility: jest.fn(),
  analyzeGearImage: jest.fn(),
  generateDeviceSupport: jest.fn(),
  runShoppingAgent: jest.fn(),
}));

const Product = require('../models/product');
const Order = require('../models/order');
const AiTelemetry = require('../models/aiTelemetry');
const { runGroundingEvals } = require('../scripts/aiGroundingEval');
const groqService = require('../services/groqService');
const adminRouter = require('../routes/admin');
const ordersRouter = require('../routes/orders');
const productsRouter = require('../routes/products');
const aiRouter = require('../routes/ai');

describe('Admin Operations, Categories & Telemetry APIs', () => {
  let app;
  let adminToken;
  let customerToken;

  beforeAll(() => {
    process.env.JWT_SECRET = 'testsecret';
    adminToken = jwt.sign({ user: { id: 'admin1', role: 'admin', email: 'admin@axoncart.test' } }, process.env.JWT_SECRET);
    customerToken = jwt.sign({ user: { id: 'cust1', role: 'customer', email: 'cust@axoncart.test' } }, process.env.JWT_SECRET);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(cookieParser());
    app.use(bodyParser.json());
    app.use('/api/admin', adminRouter);
    app.use('/api/orders', ordersRouter);
    app.use('/api/products', productsRouter);
    app.use('/api/ai', aiRouter);
  });

  describe('Admin authorization & overview', () => {
    it('403 → blocks non-admin access to /api/admin/overview and /api/orders', async () => {
      const res1 = await request(app).get('/api/admin/overview').set('Authorization', `Bearer ${customerToken}`);
      expect(res1.status).toBe(403);

      const res2 = await request(app).get('/api/orders').set('Cookie', [`axon_auth_token=${customerToken}`]);
      expect(res2.status).toBe(403);
    });

    it('200 → returns aggregated inventory, orders, and AI insights via HttpOnly cookie auth', async () => {
      Product.countDocuments.mockResolvedValueOnce(12).mockResolvedValueOnce(1);
      Product.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([{ _id: 'p1', name: 'Low Stock Dock', category: 'accessories', price: 79, stock: 2 }]),
      });

      Order.countDocuments.mockResolvedValue(4);
      Order.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { orderNumber: 'FE-111222', email: 'a@b.com', name: 'Alice', total: 299, paymentStatus: 'paid', statusHistory: [] },
        ]),
      });
      Order.aggregate.mockResolvedValue([{ revenue: 1200.5 }]);

      AiTelemetry.aggregate
        .mockResolvedValueOnce([{ _id: 'loadout', count: 5, avgLatencyMs: 320, fallbackCount: 1 }])
        .mockResolvedValueOnce([{ _id: 'headphones', count: 8, zeroResultsCount: 1 }])
        .mockResolvedValueOnce([{ _id: 'ultrawide crt', count: 2 }])
        .mockResolvedValueOnce([{ _id: 'loadout_bundle', count: 3 }]);

      const res = await request(app).get('/api/admin/overview').set('Cookie', [`axon_auth_token=${adminToken}`]);

      expect(res.status).toBe(200);
      expect(res.body.inventory.lowStockProducts).toHaveLength(1);
      expect(res.body.orders.revenue).toBe(1200.5);
      expect(res.body.aiInsights.totalAiRequests).toBe(5);
      expect(res.body.aiInsights.fallbackRatePct).toBe(20);
      expect(res.body.aiInsights.topSearchQueries[0].query).toBe('headphones');
      expect(res.body.aiInsights.conversions[0]).toEqual({ type: 'loadout_bundle', count: 3 });
    });

    it('200 → generates SEO blurb preview for admin product creation', async () => {
      groqService.generateSeoDescription.mockResolvedValue('Ultra-crisp 4K creator display engineered for zero-glare desk setups.');
      const res = await request(app)
        .post('/api/admin/seo-preview')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'AxonCart Studio 4K Monitor', description: '27-inch IPS UHD panel', category: 'electronics' });

      expect(res.status).toBe(200);
      expect(res.body.usedAi).toBe(true);
      expect(res.body.seoBlurb).toContain('4K');
    });

    it('200 → lists all paginated orders for admins', async () => {
      Order.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([{ orderNumber: 'FE-500600', email: 'buyer@test.com', total: 199, paymentStatus: 'paid', statusHistory: [] }]),
      });
      Order.countDocuments.mockResolvedValue(1);

      const res = await request(app).get('/api/orders?page=1&limit=10').set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.orders[0].orderNumber).toBe('FE-500600');
      expect(res.body.pagination.total).toBe(1);
    });

    it('200 → executes live AI grounding eval benchmark via POST /api/admin/run-eval', async () => {
      runGroundingEvals.mockResolvedValueOnce({
        passed: true,
        failures: [],
        metrics: { zeroHallucinationRatePct: 100, budgetCompliancePct: 100, criticBlueprintNodes: 2, debateTurns: 3 },
      });
      AiTelemetry.create.mockResolvedValue({ _id: 'eval-1' });
      const res = await request(app)
        .post('/api/admin/run-eval')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ mode: 'offline' });

      expect(res.status).toBe(200);
      expect(res.body.passed).toBe(true);
      expect(res.body.metrics.zeroHallucinationRatePct).toBe(100);
      expect(res.body.metrics.budgetCompliancePct).toBe(100);
    });
  });

  describe('Catalog helpers & telemetry conversions', () => {
    it('200 → returns distinct sorted categories from /api/products/categories', async () => {
      Product.distinct.mockResolvedValue(['electronics', 'accessories', 'computers']);
      const res = await request(app).get('/api/products/categories');
      expect(res.status).toBe(200);
      expect(res.body.categories).toEqual(['accessories', 'computers', 'electronics']);
    });

    it('201 → records AI conversion telemetry via POST /api/ai/telemetry', async () => {
      AiTelemetry.create.mockResolvedValue({ _id: 't1' });
      const res = await request(app)
        .post('/api/ai/telemetry')
        .send({ conversionType: 'loadout_bundle', productIds: ['p1', 'p2'], query: 'WFH desk' });

      expect(res.status).toBe(201);
      expect(res.body.recorded).toBe(true);
      expect(AiTelemetry.create).toHaveBeenCalledWith(
        expect.objectContaining({
          feature: 'conversion',
          conversionType: 'loadout_bundle',
        })
      );
    });
  });
});
