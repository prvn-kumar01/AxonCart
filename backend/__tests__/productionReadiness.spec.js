const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('../models/product');
jest.mock('../models/order');
jest.mock('../models/user');
jest.mock('../models/conversation');

const Product = require('../models/product');
const Order = require('../models/order');
const checkoutRouter = require('../routes/checkout');
const { isInlineQueueMode, getQueueMode, enqueueOrRun, startQueueWorkers } = require('../services/queueService');
const {
  isCircuitOpen,
  recordProviderFailure,
  recordProviderSuccess,
  recordProviderCall,
  getProviderQuotaDecision,
  getSemanticCachedResponse,
  setSemanticCachedResponse,
  __resetResilienceStateForTests,
} = require('../services/aiResilience');
const { validateImageMagicBytes, validateAudioMagicBytes } = require('../utils/mediaValidation');
const { csrfOriginCheck } = require('../middleware/security');
const { requestContextMiddleware, getRouteMetricsSummary } = require('../services/llmTracer');

describe('Free-Tier Production Readiness, Concurrency, Resilience & Security', () => {
  const origEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    __resetResilienceStateForTests();
    process.env = { ...origEnv };
  });

  afterAll(() => {
    process.env = origEnv;
  });

  describe('Phase 1: Queue inline mode, Request Tracing & Metrics', () => {
    it('enforces QUEUE_MODE=inline without polling Redis and executes inline job cleanly', async () => {
      process.env.QUEUE_MODE = 'inline';
      process.env.REDIS_URL = 'redis://localhost:6379';

      expect(isInlineQueueMode()).toBe(true);
      expect(getQueueMode()).toBe('inline');
      expect(startQueueWorkers({ emails: jest.fn() })).toEqual([]);

      const inlineRunner = jest.fn().mockResolvedValue('sent');
      const res = await enqueueOrRun('emails', 'order-confirmation', { id: 1 }, inlineRunner);
      expect(res.queued).toBe(false);
      expect(inlineRunner).toHaveBeenCalledWith({ id: 1 });
    });

    it('attaches X-Request-Id header and tracks route latency histograms', async () => {
      const app = express();
      app.use(requestContextMiddleware);
      app.get('/api/products/ping', (_req, res) => res.json({ ok: true }));
      app.get('/api/metrics', (_req, res) => res.json(getRouteMetricsSummary()));

      const pingRes = await request(app).get('/api/products/ping');
      expect(pingRes.status).toBe(200);
      expect(pingRes.headers['x-request-id']).toBeTruthy();

      const metricsRes = await request(app).get('/api/metrics');
      expect(metricsRes.status).toBe(200);
      expect(metricsRes.body.totalRequests).toBeGreaterThanOrEqual(1);
      expect(metricsRes.body.routes['/api/products']).toBeDefined();
      expect(typeof metricsRes.body.p95Ms).toBe('number');
    });
  });

  describe('Phase 3: 100-Way Checkout Concurrency & Idempotency Proofs', () => {
    it('allows strictly 1 success, 99 409 conflicts, and 0 oversells when 100 buyers race for stock=1', async () => {
      const targetId = new mongoose.Types.ObjectId().toString();
      let liveStock = 1;

      Product.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: targetId, name: 'Limited Edition Dock', price: 299, stock: 1, image: 'dock.jpg' }]),
      });
      Product.findOneAndUpdate.mockImplementation(async filter => {
        const minQty = filter?.stock?.$gte || 1;
        if (liveStock >= minQty) {
          liveStock -= minQty;
          return { _id: targetId, stock: liveStock };
        }
        return null;
      });
      Order.exists = jest.fn().mockResolvedValue(false);
      Order.findOne = jest.fn().mockResolvedValue(null);
      Order.prototype.ensureInitialStatus = jest.fn();
      Order.prototype.advanceStatus = jest.fn();
      Order.prototype.save = jest.fn().mockResolvedValue();

      const app = express();
      app.use(bodyParser.json());
      app.use('/api/checkout', checkoutRouter);

      const responses = await Promise.all(
        Array.from({ length: 100 }, (_, idx) =>
          request(app)
            .post('/api/checkout/create-order')
            .set('Idempotency-Key', `race-key-${idx}`)
            .send({
              items: [{ productId: targetId, quantity: 1 }],
              name: `Buyer ${idx}`,
              email: `buyer${idx}@axoncart.test`,
              shippingAddress: '100 Race St',
              cardNumber: '4242424242424242',
              cardName: `Buyer ${idx}`,
              expiry: '12/30',
              cvc: '424',
            })
        )
      );

      const createdCount = responses.filter(r => r.status === 201).length;
      const conflictCount = responses.filter(r => r.status === 409).length;

      expect(createdCount).toBe(1);
      expect(conflictCount).toBe(99);
      expect(liveStock).toBe(0);
    });

    it('deduplicates repeated create-order requests sharing the same Idempotency-Key', async () => {
      const targetId = new mongoose.Types.ObjectId().toString();
      let storedOrder = null;
      let stock = 10;

      Order.exists = jest.fn().mockResolvedValue(false);
      Order.findOne = jest.fn().mockImplementation(async ({ idempotencyKey }) =>
        storedOrder && storedOrder.idempotencyKey === idempotencyKey ? storedOrder : null
      );
      Product.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([{ _id: targetId, name: 'Pro Mouse', price: 99, stock: 10, image: 'mouse.jpg' }]),
      });
      Product.findOneAndUpdate.mockImplementation(async () => {
        stock -= 1;
        return { _id: targetId, stock };
      });
      Order.prototype.ensureInitialStatus = jest.fn();
      Order.prototype.advanceStatus = jest.fn();
      Order.prototype.save = jest.fn().mockImplementation(async function saveOrder() {
        storedOrder = {
          orderNumber: 'FE-888111',
          paymentStatus: 'demo_authorized',
          estimatedDelivery: new Date().toISOString(),
          statusHistory: [],
          items: [{ name: 'Pro Mouse', price: 99, quantity: 1 }],
          total: 99,
          idempotencyKey: this.idempotencyKey || 'same-idem-key',
        };
      });

      const app = express();
      app.use(bodyParser.json());
      app.use('/api/checkout', checkoutRouter);

      const first = await request(app)
        .post('/api/checkout/create-order')
        .set('Idempotency-Key', 'same-idem-key')
        .send({
          items: [{ productId: targetId, quantity: 1 }],
          name: 'Retry Buyer',
          email: 'retry@axoncart.test',
          shippingAddress: '10 Retry Blvd',
          cardNumber: '4242424242424242',
          cardName: 'Retry Buyer',
          expiry: '12/30',
          cvc: '424',
        });

      const retries = await Promise.all(
        Array.from({ length: 9 }, () =>
          request(app)
            .post('/api/checkout/create-order')
            .set('Idempotency-Key', 'same-idem-key')
            .send({
              items: [{ productId: targetId, quantity: 1 }],
              name: 'Retry Buyer',
              email: 'retry@axoncart.test',
              shippingAddress: '10 Retry Blvd',
              cardNumber: '4242424242424242',
              cardName: 'Retry Buyer',
              expiry: '12/30',
              cvc: '424',
            })
        )
      );

      expect(first.status).toBe(201);
      expect(retries.every(r => r.status === 200 && r.body.deduplicated === true)).toBe(true);
      expect(stock).toBe(9);
    });
  });

  describe('Phase 4: LLM Circuit Breaker, Quota Guard & Semantic Cache', () => {
    it('opens circuit breaker after 5 consecutive failures and recovers cleanly on success', () => {
      expect(isCircuitOpen('groq')).toBe(false);
      for (let i = 0; i < 5; i += 1) {
        recordProviderFailure('groq', new Error('upstream timeout'));
      }
      expect(isCircuitOpen('groq')).toBe(true);
      recordProviderSuccess('groq');
      expect(isCircuitOpen('groq')).toBe(false);
    });

    it('tracks daily provider quota thresholds at 80% warning and 100% exhaustion', async () => {
      process.env.GROQ_DAILY_CAP = '10';
      for (let i = 0; i < 8; i += 1) await recordProviderCall('groq');
      const warnState = getProviderQuotaDecision('groq');
      expect(warnState.preferFallback).toBe(true);
      expect(warnState.exhausted).toBe(false);

      await recordProviderCall('groq');
      await recordProviderCall('groq');
      const maxedState = getProviderQuotaDecision('groq');
      expect(maxedState.exhausted).toBe(true);
    });

    it('matches normalized and high-similarity semantic cache queries', async () => {
      await setSemanticCachedResponse('chat', 'Best noise cancelling headphones under $400', {
        reply: 'Sony WH-1000XM5 Headphones ($399)',
        usedAi: true,
        products: [{ id: 'p1', name: 'Sony WH-1000XM5 Headphones' }],
      });

      const exactHit = await getSemanticCachedResponse('chat', '  best noise cancelling headphones under $400  ');
      expect(exactHit).not.toBeNull();
      expect(exactHit.cacheHit).toBe(true);

      const nearHit = await getSemanticCachedResponse('chat', 'best noise cancelling headphone under $400');
      expect(nearHit).not.toBeNull();
      expect(nearHit.reply).toContain('Sony WH-1000XM5');
    });
  });

  describe('Phase 6: Security Hardening (Magic Bytes & CSRF Origin Guard)', () => {
    it('accepts valid binary magic bytes and rejects spoofed MIME payloads', () => {
      const validPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      expect(validateImageMagicBytes(validPng).ext).toBe('png');

      const spoofedHtmlPng = `data:image/png;base64,${Buffer.from('<html><script>alert(1)</script></html>').toString('base64')}`;
      expect(() => validateImageMagicBytes(spoofedHtmlPng)).toThrow(/signature/i);

      const validWebm = 'data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZw==';
      expect(validateAudioMagicBytes(validWebm).ext).toBe('webm');

      const spoofedAudio = `data:audio/webm;base64,${Buffer.from('NOT_AUDIO_BINARY').toString('base64')}`;
      expect(() => validateAudioMagicBytes(spoofedAudio)).toThrow(/signature/i);
    });

    it('rejects cross-origin state-changing requests via csrfOriginCheck while permitting allowed origins', async () => {
      const app = express();
      app.use(csrfOriginCheck(['https://axoncart.vercel.app']));
      app.post('/api/checkout/test', (_req, res) => res.json({ ok: true }));
      app.get('/api/products/test', (_req, res) => res.json({ ok: true }));

      const blocked = await request(app)
        .post('/api/checkout/test')
        .set('Origin', 'https://attacker.evil')
        .send({});
      expect(blocked.status).toBe(403);

      const allowed = await request(app)
        .post('/api/checkout/test')
        .set('Origin', 'https://axoncart.vercel.app')
        .send({});
      expect(allowed.status).toBe(200);

      const safeGet = await request(app).get('/api/products/test').set('Origin', 'https://attacker.evil');
      expect(safeGet.status).toBe(200);
    });
  });
});
