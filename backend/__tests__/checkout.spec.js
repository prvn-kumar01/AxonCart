const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('../models/product');
jest.mock('../models/order');

const Product = require('../models/product');
const Order = require('../models/order');
const checkoutRouter = require('../routes/checkout');

describe('POST /api/checkout/create-order', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.STRIPE_SECRET_KEY;

    Order.exists = jest.fn().mockResolvedValue(false);
    Order.prototype.ensureInitialStatus = jest.fn();
    Order.prototype.advanceStatus = jest.fn();
    Order.prototype.save = jest.fn().mockResolvedValue();

    app = express();
    app.use(bodyParser.json());
    app.use('/api/checkout', checkoutRouter);
  });

  it('400 → missing required fields', async () => {
    const res = await request(app)
      .post('/api/checkout/create-order')
      .send({
        items: [],
        email: 'a@b.com',
      });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Missing required fields' });
  });

  it('400 → invalid email format', async () => {
    const payload = {
      items: [{ productId: 'p1', quantity: 1 }],
      name: 'Test',
      email: 'invalid-email',
      shippingAddress: 'Addr',
      cardNumber: '4111111111111111',
      cardName: 'Test',
      expiry: '01/23',
      cvc: '123',
    };
    const res = await request(app)
      .post('/api/checkout/create-order')
      .send(payload);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid email format' });
  });

  it('400 → invalid card number', async () => {
    const payload = {
      items: [{ productId: 'p1', quantity: 1 }],
      name: 'Test',
      email: 't@e.com',
      shippingAddress: 'Addr',
      cardNumber: '1234',
      cardName: 'Test',
      expiry: '01/23',
      cvc: '123',
    };
    const res = await request(app)
      .post('/api/checkout/create-order')
      .send(payload);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid card number' });
  });

  it('400 → invalid expiry date', async () => {
    const payload = {
      items: [{ productId: 'p1', quantity: 1 }],
      name: 'Test',
      email: 't@e.com',
      shippingAddress: 'Addr',
      cardNumber: '4111111111111111',
      cardName: 'Test',
      expiry: '13/99',
      cvc: '123',
    };
    const res = await request(app)
      .post('/api/checkout/create-order')
      .send(payload);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid expiry date' });
  });

  it('400 → invalid CVC', async () => {
    const payload = {
      items: [{ productId: 'p1', quantity: 1 }],
      name: 'Test',
      email: 't@e.com',
      shippingAddress: 'Addr',
      cardNumber: '4111111111111111',
      cardName: 'Test',
      expiry: '01/23',
      cvc: '12',
    };
    const res = await request(app)
      .post('/api/checkout/create-order')
      .send(payload);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid CVC' });
  });

  it('409 → rolls back reserved inventory when a second item is out of stock', async () => {
    const id1 = new mongoose.Types.ObjectId().toString();
    const id2 = new mongoose.Types.ObjectId().toString();

    Product.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        { _id: id1, name: 'Item 1', price: 50, stock: 5 },
        { _id: id2, name: 'Item 2', price: 30, stock: 0 },
      ]),
    });

    Product.findOneAndUpdate
      .mockResolvedValueOnce({ _id: id1, stock: 3 })
      .mockResolvedValueOnce(null);
    Product.updateOne.mockResolvedValue({ modifiedCount: 1 });

    const res = await request(app)
      .post('/api/checkout/create-order')
      .send({
        items: [
          { productId: id1, quantity: 2 },
          { productId: id2, quantity: 1 },
        ],
        name: 'Test User',
        email: 'user@example.com',
        shippingAddress: '123 Main St',
        cardNumber: '4111111111111111',
        cardName: 'Test User',
        expiry: '12/29',
        cvc: '123',
      });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Insufficient stock for Item 2/i);
    expect(Product.updateOne).toHaveBeenCalledWith({ _id: id1 }, { $inc: { stock: 2 } });
  });

  it('201 → computes authoritative server total and decrements stock', async () => {
    const id1 = new mongoose.Types.ObjectId().toString();

    Product.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        { _id: id1, name: 'Headphones', price: 199, stock: 10, image: 'img.jpg' },
      ]),
    });
    Product.findOneAndUpdate.mockResolvedValueOnce({ _id: id1, stock: 8 });

    const res = await request(app)
      .post('/api/checkout/create-order')
      .send({
        items: [{ productId: id1, quantity: 2 }],
        name: 'Test User',
        email: 'user@example.com',
        shippingAddress: '123 Main St',
        cardNumber: '4111111111111111',
        cardName: 'Test User',
        expiry: '12/29',
        cvc: '123',
      });

    expect(res.status).toBe(201);
    expect(res.body.total).toBe(398);
    expect(res.body.orderNumber).toMatch(/^FE-/);
    expect(Product.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id1, stock: { $gte: 2 } },
      { $inc: { stock: -2 } },
      { new: true }
    );
  });

  it('200 → deduplicates repeat create-order submissions with same idempotencyKey', async () => {
    Order.findOne = jest.fn().mockResolvedValue({
      orderNumber: 'FE-777888',
      paymentStatus: 'paid',
      estimatedDelivery: '2026-12-01T00:00:00.000Z',
      statusHistory: [{ code: 'ORDER_PLACED', label: 'Order placed' }],
      items: [{ name: 'Laptop', price: 999, quantity: 1 }],
      total: 999,
    });

    const res = await request(app)
      .post('/api/checkout/create-order')
      .set('Idempotency-Key', 'idem-key-123')
      .send({
        items: [{ productId: new mongoose.Types.ObjectId().toString(), quantity: 1 }],
        name: 'Test User',
        email: 'user@example.com',
        shippingAddress: '123 Main St',
        paymentIntentId: 'pi_123',
      });

    expect(res.status).toBe(200);
    expect(res.body.deduplicated).toBe(true);
    expect(res.body.orderNumber).toBe('FE-777888');
    expect(Product.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('GET /api/checkout/config → reflects Stripe configuration status', async () => {
    const offRes = await request(app).get('/api/checkout/config');
    expect(offRes.status).toBe(200);
    expect(offRes.body).toEqual({ stripeEnabled: false, publishableKey: null });

    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_123';
    const onRes = await request(app).get('/api/checkout/config');
    expect(onRes.status).toBe(200);
    expect(onRes.body).toEqual({ stripeEnabled: true, publishableKey: 'pk_test_123' });

    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PUBLISHABLE_KEY;
  });
});
