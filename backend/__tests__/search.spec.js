const express = require('express');
const bodyParser = require('body-parser');
const request = require('supertest');

jest.mock('../models/product');
jest.mock('../services/embeddingService', () => ({
  embedText: jest.fn(),
  EMBEDDING_TASK_TYPES: { RETRIEVAL_QUERY: 'RETRIEVAL_QUERY' },
}));
jest.mock('../pineconeClient', () => ({
  queryByVector: jest.fn(),
}));

const Product = require('../models/product');
const { embedText } = require('../services/embeddingService');
const { queryByVector } = require('../pineconeClient');
const searchRouter = require('../routes/search');

function mockProductFindChain(result, shouldReject = false) {
  const chain = {
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: shouldReject ? jest.fn().mockRejectedValue(result) : jest.fn().mockResolvedValue(result),
  };
  Product.find.mockReturnValue(chain);
  return chain;
}

beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('Search API', () => {
  let app;
  const origEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...origEnv };
    delete process.env.GOOGLE_AI_API_KEY;
    delete process.env.PINECONE_API_KEY;
    delete process.env.PINECONE_HOST;

    app = express();
    app.use(bodyParser.json());
    app.use('/api/search', searchRouter);
  });

  afterAll(() => {
    process.env = origEnv;
  });

  it('200 → returns products matching the query via safe regex fallback', async () => {
    const fakeProducts = [
      { _id: '1', name: 'FooBar', description: 'Test product', price: 10 },
      { _id: '2', name: 'BarBaz', description: 'Another test', price: 20 },
    ];
    mockProductFindChain(fakeProducts);
    Product.countDocuments.mockResolvedValue(2);

    const res = await request(app).get('/api/search?q=bar');

    expect(res.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith({
      $or: [
        { name: /bar/i },
        { description: /bar/i },
        { brand: /bar/i },
        { category: /bar/i },
      ],
    });
    expect(res.body).toEqual({
      products: [
        { _id: '1', id: '1', name: 'FooBar', description: 'Test product', price: 10 },
        { _id: '2', id: '2', name: 'BarBaz', description: 'Another test', price: 20 },
      ],
      pagination: { page: 1, limit: 20, total: 2, pages: 1 },
    });
  });

  it('200 → escapes regex special characters to prevent ReDoS/crashes', async () => {
    mockProductFindChain([]);
    Product.countDocuments.mockResolvedValue(0);

    const res = await request(app).get('/api/search?q=usb-c%20%5Bpro%2B%2B%5D(');

    expect(res.status).toBe(200);
    expect(res.body.products).toEqual([]);
    expect(res.body.pagination.total).toBe(0);
  });

  it('200 → returns all products paginated when no query is provided', async () => {
    const allProducts = [
      { _id: 'a', name: 'Alpha', description: 'Desc A', price: 5 },
      { _id: 'b', name: 'Beta', description: 'Desc B', price: 15 },
    ];
    mockProductFindChain(allProducts);
    Product.countDocuments.mockResolvedValue(2);

    const res = await request(app).get('/api/search');

    expect(res.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith({});
    expect(res.body).toEqual({
      products: [
        { _id: 'a', id: 'a', name: 'Alpha', description: 'Desc A', price: 5 },
        { _id: 'b', id: 'b', name: 'Beta', description: 'Desc B', price: 15 },
      ],
      pagination: { page: 1, limit: 20, total: 2, pages: 1 },
    });
  });

  it('200 → uses Pinecone vector search when configured and preserves relevance order', async () => {
    process.env.GOOGLE_AI_API_KEY = 'g-key';
    process.env.PINECONE_API_KEY = 'p-key';
    process.env.PINECONE_HOST = 'https://pinecone.test';

    embedText.mockResolvedValue([0.1, 0.2]);
    queryByVector.mockResolvedValue({
      matches: [{ metadata: { mongoId: '2' } }, { metadata: { mongoId: '1' } }],
    });
    Product.find.mockReturnValue({
      lean: jest.fn().mockResolvedValue([
        { _id: '1', name: 'First', price: 10 },
        { _id: '2', name: 'Second', price: 20 },
      ]),
    });

    const res = await request(app).get('/api/search?q=headphones');

    expect(res.status).toBe(200);
    expect(embedText).toHaveBeenCalledWith('headphones', { taskType: 'RETRIEVAL_QUERY' });
    expect(res.body.products.map(p => p.id)).toEqual(['2', '1']);
  });

  it('500 → internal server error', async () => {
    mockProductFindChain(new Error('DB error'), true);
    Product.countDocuments.mockRejectedValue(new Error('DB error'));

    const res = await request(app).get('/api/search?q=test');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'An error occurred during the search.' });
  });
});
