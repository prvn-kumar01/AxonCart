const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

jest.mock('../models/product');
jest.mock('../models/order');
jest.mock('../models/user');
jest.mock('../models/conversation');

const Product = require('../models/product');
const Order = require('../models/order');
const User = require('../models/user');
const aiRouter = require('../routes/ai');
const authRouter = require('../routes/auth');
const checkoutRouter = require('../routes/checkout');
const productsRouter = require('../routes/products');
const { checkDeterministicCompatibility, deriveDeviceIntelligence } = require('../utils/catalogSpecs');
const { CompareResultSchema, parseJsonWithZod } = require('../services/aiSchemas');

describe('Integrated Groq + Zod AI & Catalog Intelligence', () => {
  let app;

  beforeAll(() => {
    process.env.JWT_SECRET = 'testsecret';
  });

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.GROQ_API_KEY;
    delete process.env.GOOGLE_AI_API_KEY;
    delete process.env.PINECONE_API_KEY;

    app = express();
    app.use(bodyParser.json({ limit: '6mb' }));
    app.use('/api/ai', aiRouter);
    app.use('/api/auth', authRouter);
    app.use('/api/checkout', checkoutRouter);
    app.use('/api/products', productsRouter);
  });

  describe('Catalog Specs & Compatibility Engine', () => {
    it('derives structured deviceRole, specs, and default regret predictor insights', () => {
      const derived = deriveDeviceIntelligence({
        name: 'Apple Watch Series 7',
        category: 'electronics',
        brand: 'Apple',
        description: 'Smartwatch',
      });
      expect(derived.deviceRole).toBe('wearable');
      expect(derived.specs.ecosystem).toBe('Apple');
      expect(derived.aiInsights.skipIf[0]).toMatch(/Android/i);

      const chargerRole = deriveDeviceIntelligence({
        name: 'Anker 100W 3-Port USB-C GaN II Fast Charger',
        description: 'Powering laptops, tablets, and phones.',
        category: 'accessories',
        brand: 'Anker',
      });
      expect(chargerRole.deviceRole).toBe('accessory');

      const dockRole = deriveDeviceIntelligence({
        name: 'CalDigit TS4 Thunderbolt 4 USB-C Hub Dock',
        description: '18-port desktop Thunderbolt 4 dock.',
        category: 'accessories',
        brand: 'CalDigit',
      });
      expect(dockRole.deviceRole).toBe('accessory');
    });

    it('detects Apple Watch + Android conflict and duplicate roles against Gear Locker', () => {
      const report = checkDeterministicCompatibility(
        [
          { name: 'Apple Watch Series 7', brand: 'Apple', category: 'electronics' },
          { name: 'MacBook Air M2', brand: 'Apple', category: 'computers' },
        ],
        [{ label: 'Samsung Galaxy S22', brand: 'Samsung', deviceRole: 'smartphone' }, { label: 'Dell XPS 13', deviceRole: 'laptop' }]
      );

      expect(report.compatible).toBe(false);
      expect(report.warnings.some(w => /Apple Watch/i.test(w))).toBe(true);
      expect(report.duplicates.some(d => /Multiple laptop/i.test(d))).toBe(true);
    });

    it('parses markdown-fenced JSON cleanly with Zod', () => {
      const raw = '```json\n{"winnerProductId":"p1","winnerReason":"Fastest GPU","keyDifferences":[],"useCaseVerdicts":[],"valueVerdict":"Best overall."}\n```';
      const parsed = parseJsonWithZod(raw, CompareResultSchema);
      expect(parsed.ok).toBe(true);
      expect(parsed.data.winnerProductId).toBe('p1');
    });
  });

  describe('Loadout Builder, Swap, Compatibility & Support', () => {
    const idLaptop = new mongoose.Types.ObjectId().toString();
    const idLaptopCheap = new mongoose.Types.ObjectId().toString();
    const idAudio = new mongoose.Types.ObjectId().toString();

    const mockCatalog = [
      { _id: idLaptop, name: 'MacBook Pro 14', price: 1400, category: 'computers', brand: 'Apple', stock: 5, rating: 4.9, description: 'Pro laptop' },
      { _id: idLaptopCheap, name: 'Dell XPS 13', price: 999, category: 'computers', brand: 'Dell', stock: 8, rating: 4.6, description: 'Ultrabook laptop' },
      { _id: idAudio, name: 'Sony WH-1000XM5 Headphones', price: 399, category: 'electronics', brand: 'Sony', stock: 12, rating: 4.8, description: 'ANC headphones' },
    ];

    it('POST /api/ai/loadout builds budget-compliant slots and respects ownedGear', async () => {
      Product.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(mockCatalog),
      });

      const res = await request(app)
        .post('/api/ai/loadout')
        .send({
          mission: 'Coding setup',
          budget: 1850,
          ownedGear: [{ label: 'Sony WH-1000XM4', deviceRole: 'audio' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.totalCost).toBeLessThanOrEqual(1850);
      expect(res.body.slots.some(s => s.slotRole === 'audio')).toBe(false);
      expect(res.body.slots.some(s => s.slotRole === 'laptop')).toBe(true);
    });

    it('POST /api/ai/loadout splits budget across multiple roles instead of buying a single maxed item', async () => {
      const multiCatalog = [
        { _id: new mongoose.Types.ObjectId().toString(), name: 'LG OLED Pro Laptop', price: 1999, category: 'computers', brand: 'LG', stock: 5, rating: 4.9, description: 'Flagship laptop' },
        { _id: new mongoose.Types.ObjectId().toString(), name: 'MacBook Air M2', price: 1199, category: 'computers', brand: 'Apple', stock: 6, rating: 4.8, description: 'Laptop' },
        { _id: new mongoose.Types.ObjectId().toString(), name: 'Sony WH-1000XM5 Headphones', price: 399, category: 'electronics', brand: 'Sony', stock: 10, rating: 4.8, description: 'Headphones' },
        { _id: new mongoose.Types.ObjectId().toString(), name: 'CalDigit TS4 Thunderbolt 4 Dock', price: 349, category: 'accessories', brand: 'CalDigit', stock: 8, rating: 4.9, description: 'Desktop dock' },
      ];
      Product.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(multiCatalog),
      });

      const res = await request(app).post('/api/ai/loadout').send({
        mission: 'coding desk setup',
        budget: 2000,
      });

      expect(res.status).toBe(200);
      expect(res.body.totalCost).toBeLessThanOrEqual(2000);
      expect(res.body.slots.length).toBeGreaterThanOrEqual(2);
    });

    it('POST /api/ai/loadout/swap swaps slot to cheaper alternative', async () => {
      Product.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(mockCatalog[0]) });
      Product.find.mockReturnValue({ lean: jest.fn().mockResolvedValue(mockCatalog) });

      const res = await request(app)
        .post('/api/ai/loadout/swap')
        .send({
          slotRole: 'laptop',
          currentProductId: idLaptop,
          direction: 'cheaper',
          budget: 2000,
          otherSlotsTotal: 399,
        });

      expect(res.status).toBe(200);
      expect(res.body.product.id).toBe(idLaptopCheap);
    });

    it('POST /api/ai/support-device checks order ownership & 30-day return eligibility', async () => {
      const token = jwt.sign({ user: { id: 'u1', email: 'buyer@axoncart.test', role: 'customer' } }, process.env.JWT_SECRET);
      Order.findOne.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          orderNumber: 'FE-123456',
          createdAt: new Date().toISOString(),
          items: [{ productId: idAudio, name: 'Sony WH-1000XM5 Headphones', price: 399 }],
        }),
      });
      Product.findById.mockReturnValue({ lean: jest.fn().mockResolvedValue(mockCatalog[2]) });

      const res = await request(app)
        .post('/api/ai/support-device')
        .set('Authorization', `Bearer ${token}`)
        .send({ orderNumber: 'FE-123456', productId: idAudio, question: 'How do I pair multipoint?' });

      expect(res.status).toBe(200);
      expect(res.body.returnEligible).toBe(true);
      expect(res.body.support.quickStartSteps.length).toBeGreaterThanOrEqual(2);
    });

    it('POST /api/ai/chat/stream returns SSE stream with final done payload', async () => {
      Product.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([mockCatalog[2]]),
      });

      const res = await request(app)
        .post('/api/ai/chat/stream')
        .send({ message: 'Best headphones under $500' });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/event-stream/i);
      expect(res.text).toContain('"type":"done"');
    });
  });

  describe('Gear Locker, Product Insights & Margin-Guarded Bundle Quote', () => {
    it('POST & GET /api/auth/gear-locker saves owned device for authenticated customer', async () => {
      const token = jwt.sign({ user: { id: 'u1', email: 'u@test.com', role: 'customer' } }, process.env.JWT_SECRET);
      const mockUser = {
        _id: 'u1',
        gearLocker: [],
        save: jest.fn().mockResolvedValue(),
      };
      User.findById.mockResolvedValue(mockUser);

      const postRes = await request(app)
        .post('/api/auth/gear-locker')
        .set('Authorization', `Bearer ${token}`)
        .send({ label: 'MacBook Air M2', brand: 'Apple' });

      expect(postRes.status).toBe(201);
      expect(postRes.body.gearLocker).toHaveLength(1);
      expect(postRes.body.gearLocker[0].deviceRole).toBe('laptop');
    });

    it('GET /api/products/:id/insights returns Should You Buy This data', async () => {
      const pid = new mongoose.Types.ObjectId().toString();
      Product.findById.mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: pid,
          name: 'Acer Predator Helios 300',
          price: 1299,
          category: 'computers',
          description: 'Gaming laptop with RTX',
        }),
      });

      const res = await request(app).get(`/api/products/${pid}/insights`);
      expect(res.status).toBe(200);
      expect(res.body.deviceRole).toBe('laptop');
      expect(Array.isArray(res.body.aiInsights.bestFitFor)).toBe(true);
      expect(Array.isArray(res.body.aiInsights.skipIf)).toBe(true);
    });

    it('POST /api/checkout/quote applies 8% multi-role bundle discount capped at $150', async () => {
      const id1 = new mongoose.Types.ObjectId().toString();
      const id2 = new mongoose.Types.ObjectId().toString();

      Product.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: id1, name: 'MacBook Pro 14', price: 2000, category: 'computers', stock: 4 },
          { _id: id2, name: 'Sony WH-1000XM5 Headphones', price: 500, category: 'electronics', stock: 10 },
        ]),
      });

      const res = await request(app)
        .post('/api/checkout/quote')
        .send({
          items: [
            { productId: id1, quantity: 1 },
            { productId: id2, quantity: 1 },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.eligibleForBundle).toBe(true);
      expect(res.body.subtotal).toBe(2500);
      // 8% of 2500 = 200 -> strictly capped at $150!
      expect(res.body.discountAmount).toBe(150);
      expect(res.body.total).toBe(2350);
      expect(res.body.appliedPromo).toBe('SETUP_BUNDLE_8');
    });
  });

  describe('Next-Gen Applied AI Endpoints (Blueprint Critic, Debate, Desk Audit, Voice, Buyer Memory)', () => {
    it('POST /api/ai/compare/debate returns multi-persona turns grounded strictly in compared products', async () => {
      const id1 = new mongoose.Types.ObjectId().toString();
      const id2 = new mongoose.Types.ObjectId().toString();
      Product.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: id1, name: 'MacBook Air M2', price: 1199, category: 'computers', brand: 'Apple', rating: 4.9, stock: 5, description: 'Ultrabook' },
          { _id: id2, name: 'Dell XPS 13', price: 999, category: 'computers', brand: 'Dell', rating: 4.5, stock: 7, description: 'Windows ultrabook' },
        ]),
      });

      const res = await request(app)
        .post('/api/ai/compare/debate')
        .send({ productIds: [id1, id2], focus: 'travel' });

      expect(res.status).toBe(200);
      expect(res.body.debate.turns.length).toBeGreaterThanOrEqual(2);
      expect([id1, id2]).toContain(res.body.debate.consensusProductId);
    });

    it('POST /api/ai/workspace-audit validates image and returns 4-metric audit + 3 upgrade tiers', async () => {
      const idStand = new mongoose.Types.ObjectId().toString();
      const idKeyboard = new mongoose.Types.ObjectId().toString();
      const idHub = new mongoose.Types.ObjectId().toString();

      Product.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          { _id: idStand, name: 'Rain Design mStand Stand', price: 49, category: 'accessories', stock: 10 },
          { _id: idKeyboard, name: 'Keychron K2 Mechanical Keyboard', price: 99, category: 'accessories', stock: 10 },
          { _id: idHub, name: 'CalDigit TS4 Thunderbolt Hub', price: 349, category: 'accessories', stock: 5 },
        ]),
      });

      const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const res = await request(app)
        .post('/api/ai/workspace-audit')
        .send({ imageDataUrl: png, prompt: 'Coding desk' });

      expect(res.status).toBe(200);
      expect(typeof res.body.scores.ergonomics).toBe('number');
      expect(res.body.tiers.length).toBe(3);
      expect(res.body.tiers[0].items.length).toBeGreaterThan(0);
    });

    it('POST /api/ai/voice-transcribe validates audio data URL and falls back cleanly offline', async () => {
      const audio = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZw==';
      const res = await request(app)
        .post('/api/ai/voice-transcribe')
        .send({ audioDataUrl: audio, prompt: 'macbook air' });

      expect(res.status).toBe(200);
      expect(res.body.text).toBe('macbook air');

      const badRes = await request(app).post('/api/ai/voice-transcribe').send({ audioDataUrl: 'bad-data' });
      expect(badRes.status).toBe(400);
    });

    it('PUT /api/auth/ai-profile updates buyer memory profile cleanly', async () => {
      const token = jwt.sign({ user: { id: 'u-mem', role: 'customer' } }, process.env.JWT_SECRET);
      const mockUser = { _id: 'u-mem', aiProfile: {}, save: jest.fn().mockResolvedValue() };
      User.findById.mockResolvedValue(mockUser);

      const res = await request(app)
        .put('/api/auth/ai-profile')
        .set('Authorization', `Bearer ${token}`)
        .send({
          preferredEcosystems: ['Apple'],
          avoidTags: ['Heavy > 2kg'],
          primaryUseCase: 'Remote engineering',
          budgetStyle: 'premium',
        });

      expect(res.status).toBe(200);
      expect(res.body.aiProfile.preferredEcosystems).toEqual(['Apple']);
      expect(res.body.aiProfile.budgetStyle).toBe('premium');
      expect(mockUser.save).toHaveBeenCalled();
    });
  });
});
