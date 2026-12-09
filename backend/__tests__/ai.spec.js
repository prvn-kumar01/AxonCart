const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');
const mongoose = require('mongoose');

jest.mock('../models/product');
jest.mock('../services/embeddingService', () => ({
  embedText: jest.fn(),
  EMBEDDING_TASK_TYPES: { RETRIEVAL_QUERY: 'RETRIEVAL_QUERY' },
}));
jest.mock('../pineconeClient', () => ({
  queryByVector: jest.fn(),
}));
jest.mock('../services/groqService', () => ({
  shoppingAssistantReply: jest.fn(),
  compareProductsWithAi: jest.fn(),
}));

const Product = require('../models/product');
const { shoppingAssistantReply, compareProductsWithAi } = require('../services/groqService');
const aiRouter = require('../routes/ai');

describe('AI Shopping Assistant & Compare API', () => {
  let app;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.GOOGLE_AI_API_KEY;
    delete process.env.PINECONE_API_KEY;
    delete process.env.PINECONE_HOST;

    app = express();
    app.use(bodyParser.json());
    app.use('/api/ai', aiRouter);
  });

  describe('POST /api/ai/chat', () => {
    it('400 → rejects empty message', async () => {
      const res = await request(app).post('/api/ai/chat').send({ message: '   ' });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatch(/Message is required/i);
    });

    it('200 → parses budget constraint, queries in-stock catalog, and returns grounded products', async () => {
      const fakeId = new mongoose.Types.ObjectId().toString();
      const mockProducts = [
        {
          _id: fakeId,
          name: 'Sony WH-1000XM5 Headphones',
          price: 399,
          category: 'electronics',
          brand: 'Sony',
          stock: 15,
          rating: 4.8,
          description: 'Noise-canceling wireless headphones',
        },
      ];

      const chain = {
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        lean: jest.fn().mockResolvedValue(mockProducts),
      };
      Product.find.mockReturnValue(chain);
      shoppingAssistantReply.mockResolvedValue({
        reply: 'Check out the Sony WH-1000XM5 Headphones for $399.',
        usedAi: false,
      });

      const res = await request(app)
        .post('/api/ai/chat')
        .send({ message: 'Need headphones under $500' });

      expect(res.status).toBe(200);
      expect(Product.find).toHaveBeenCalledWith(
        expect.objectContaining({
          stock: { $gt: 0 },
          price: { $lte: 500 },
        })
      );
      expect(res.body.reply).toContain('Sony WH-1000XM5');
      expect(res.body.products).toHaveLength(1);
      expect(res.body.products[0].id).toBe(fakeId);
    });
  });

  describe('POST /api/ai/compare', () => {
    it('400 → requires at least 2 productIds', async () => {
      const res = await request(app)
        .post('/api/ai/compare')
        .send({ productIds: ['507f1f77bcf86cd799439011'] });
      expect(res.status).toBe(400);
    });

    it('200 → returns authoritative products and comparison analysis', async () => {
      const id1 = new mongoose.Types.ObjectId().toString();
      const id2 = new mongoose.Types.ObjectId().toString();

      Product.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: id1, name: 'Laptop A', price: 1199, category: 'computers', rating: 4.7, stock: 5, description: 'Light' },
          { _id: id2, name: 'Laptop B', price: 1999, category: 'computers', rating: 4.9, stock: 3, description: 'Pro' },
        ]),
      });
      compareProductsWithAi.mockResolvedValue({
        analysis: 'Laptop A offers better portability; Laptop B is faster.',
        usedAi: true,
      });

      const res = await request(app)
        .post('/api/ai/compare')
        .send({ productIds: [id1, id2], focus: 'travel' });

      expect(res.status).toBe(200);
      expect(res.body.products).toHaveLength(2);
      expect(res.body.analysis).toContain('Laptop A');
    });
  });
});
