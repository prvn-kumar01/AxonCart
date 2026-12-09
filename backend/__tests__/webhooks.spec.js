const crypto = require('crypto');
const express = require('express');
const request = require('supertest');

jest.mock('../models/order');
const Order = require('../models/order');
const { router: webhooksRouter } = require('../routes/webhooks');

function signPayload(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const sig = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');
  return `t=${timestamp},v1=${sig}`;
}

describe('POST /api/webhooks/stripe', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_secret';
    app = express();
    app.use('/api/webhooks', webhooksRouter);
  });

  afterEach(() => {
    delete process.env.STRIPE_WEBHOOK_SECRET;
  });

  it('400 → rejects invalid Stripe signature', async () => {
    const res = await request(app)
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 't=12345,v1=deadbeef')
      .send(JSON.stringify({ type: 'payment_intent.succeeded', data: { object: { id: 'pi_1' } } }));

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Invalid Stripe webhook signature/i);
  });

  it('200 → marks order paid and advances status on payment_intent.succeeded', async () => {
    const mockOrder = {
      orderNumber: 'FE-100200',
      paymentStatus: 'pending',
      statusHistory: [],
      ensureInitialStatus: jest.fn(),
      advanceStatus: jest.fn(),
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(),
    };
    Order.findOne.mockResolvedValue(mockOrder);

    const payload = JSON.stringify({
      type: 'payment_intent.succeeded',
      data: { object: { id: 'pi_success_1' } },
    });
    const sig = signPayload(payload, process.env.STRIPE_WEBHOOK_SECRET);

    const res = await request(app)
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', sig)
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);
    expect(mockOrder.paymentStatus).toBe('paid');
    expect(mockOrder.advanceStatus).toHaveBeenCalledWith('PAYMENT_VERIFIED');
    expect(mockOrder.save).toHaveBeenCalled();
  });

  it('200 → updates paymentStatus on payment_intent.payment_failed and charge.refunded', async () => {
    const failedOrder = {
      orderNumber: 'FE-100201',
      paymentStatus: 'pending',
      save: jest.fn().mockResolvedValue(),
    };
    Order.findOne.mockResolvedValueOnce(failedOrder);

    const failPayload = JSON.stringify({
      type: 'payment_intent.payment_failed',
      data: { object: { id: 'pi_fail_1', last_payment_error: { message: 'Card declined' } } },
    });
    const failRes = await request(app)
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signPayload(failPayload, process.env.STRIPE_WEBHOOK_SECRET))
      .send(failPayload);

    expect(failRes.status).toBe(200);
    expect(failedOrder.paymentStatus).toBe('failed');
    expect(failedOrder.paymentFailureReason).toBe('Card declined');

    const paidOrder = {
      orderNumber: 'FE-100202',
      paymentStatus: 'paid',
      save: jest.fn().mockResolvedValue(),
    };
    Order.findOne.mockResolvedValueOnce(paidOrder);

    const refundPayload = JSON.stringify({
      type: 'charge.refunded',
      data: { object: { id: 'ch_1', payment_intent: 'pi_refund_1' } },
    });
    const refundRes = await request(app)
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', signPayload(refundPayload, process.env.STRIPE_WEBHOOK_SECRET))
      .send(refundPayload);

    expect(refundRes.status).toBe(200);
    expect(paidOrder.paymentStatus).toBe('refunded');
  });
});
