const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');
const jwt = require('jsonwebtoken');

jest.mock('../models/order');
const Order = require('../models/order');
const ordersRouter = require('../routes/orders');

describe('Orders API', () => {
  let app;

  beforeAll(() => {
    process.env.JWT_SECRET = 'testsecret';
  });

  beforeEach(() => {
    jest.clearAllMocks();
    app = express();
    app.use(bodyParser.json());
    app.use('/api/orders', ordersRouter);
  });

  describe('POST /api/orders/track', () => {
    it('200 → returns deterministic status without random mutation', async () => {
      const mockOrder = {
        orderNumber: 'FE-123456',
        email: 'buyer@example.com',
        paymentStatus: 'paid',
        statusHistory: [{ code: 'ORDER_PLACED', label: 'Order placed', description: 'Received', enteredAt: new Date().toISOString() }],
        total: 199,
        items: [],
        ensureInitialStatus: jest.fn(),
        isModified: jest.fn().mockReturnValue(false),
        save: jest.fn(),
        advanceStatus: jest.fn(),
      };
      Order.findOne.mockResolvedValue(mockOrder);

      const res = await request(app)
        .post('/api/orders/track')
        .send({ orderNumber: 'fe-123456', email: 'Buyer@Example.com' });

      expect(res.status).toBe(200);
      expect(Order.findOne).toHaveBeenCalledWith({
        orderNumber: 'FE-123456',
        email: 'buyer@example.com',
      });
      expect(mockOrder.advanceStatus).not.toHaveBeenCalled();
      expect(res.body.currentStatus.code).toBe('ORDER_PLACED');
    });
  });

  describe('GET /api/orders/my-orders', () => {
    it('401 → requires auth token', async () => {
      const res = await request(app).get('/api/orders/my-orders');
      expect(res.status).toBe(401);
    });

    it('200 → returns orders for authenticated user', async () => {
      const token = jwt.sign({ user: { id: 'u1', role: 'customer', email: 'u@e.com' } }, process.env.JWT_SECRET);
      Order.find.mockReturnValue({
        sort: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue([
          {
            orderNumber: 'FE-999111',
            items: [],
            total: 49,
            paymentStatus: 'paid',
            statusHistory: [{ code: 'PAYMENT_VERIFIED', label: 'Payment verified' }],
          },
        ]),
      });

      const res = await request(app)
        .get('/api/orders/my-orders')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.orders).toHaveLength(1);
      expect(res.body.orders[0].orderNumber).toBe('FE-999111');
    });
  });

  describe('PATCH /api/orders/:orderNumber/status', () => {
    it('403 → rejects non-admin user', async () => {
      const token = jwt.sign({ user: { id: 'u1', role: 'customer' } }, process.env.JWT_SECRET);
      const res = await request(app)
        .patch('/api/orders/FE-123456/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ statusCode: 'IN_TRANSIT' });

      expect(res.status).toBe(403);
    });

    it('200 → allows admin to advance order status', async () => {
      const token = jwt.sign({ user: { id: 'admin1', role: 'admin' } }, process.env.JWT_SECRET);
      const mockOrder = {
        orderNumber: 'FE-123456',
        statusHistory: [{ code: 'ORDER_PLACED', label: 'Order placed' }],
        ensureInitialStatus: jest.fn(),
        advanceStatus: jest.fn().mockImplementation(function () {
          this.statusHistory.push({ code: 'PAYMENT_VERIFIED', label: 'Payment verified' });
          return true;
        }),
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue(),
      };
      Order.findOne.mockResolvedValue(mockOrder);

      const res = await request(app)
        .patch('/api/orders/FE-123456/status')
        .set('Authorization', `Bearer ${token}`)
        .send({ statusCode: 'PAYMENT_VERIFIED' });

      expect(res.status).toBe(200);
      expect(mockOrder.advanceStatus).toHaveBeenCalledWith('PAYMENT_VERIFIED');
      expect(res.body.currentStatus.code).toBe('PAYMENT_VERIFIED');
    });
  });
});
