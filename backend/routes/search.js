const express = require('express');
const router = express.Router();
const Product = require('../models/product');
const { embedText, EMBEDDING_TASK_TYPES } = require('../services/embeddingService');
const { queryByVector } = require('../pineconeClient');
const { recordTelemetry } = require('../services/telemetryService');

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RRF_K = 60;

function fuseHybridResults(vectorDocs = [], keywordDocs = []) {
  if (!keywordDocs.length) return vectorDocs;
  const scores = new Map();
  const docById = new Map();

  vectorDocs.forEach((doc, idx) => {
    const id = String(doc._id || doc.id);
    docById.set(id, doc);
    scores.set(id, (scores.get(id) || 0) + 1 / (RRF_K + idx + 1));
  });

  keywordDocs.forEach((doc, idx) => {
    const id = String(doc._id || doc.id);
    if (!docById.has(id)) docById.set(id, doc);
    scores.set(id, (scores.get(id) || 0) + 0.85 / (RRF_K + idx + 1));
  });

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => docById.get(id));
}

const formatProducts = products =>
  (products || []).map(product => ({
    ...product,
    id: product._id ? product._id.toString() : product.id,
  }));

const buildSearchFilter = (trimmedQuery, { category, minPrice, maxPrice, inStock } = {}) => {
  const filter = {};

  if (trimmedQuery) {
    const queryRegex = new RegExp(escapeRegex(trimmedQuery), 'i');
    filter.$or = [{ name: queryRegex }, { description: queryRegex }, { brand: queryRegex }, { category: queryRegex }];
  }

  if (category && category !== 'all') {
    filter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
  }

  const parsedMin = minPrice !== undefined && minPrice !== '' ? Number(minPrice) : null;
  const parsedMax = maxPrice !== undefined && maxPrice !== '' ? Number(maxPrice) : null;
  if (Number.isFinite(parsedMin) || Number.isFinite(parsedMax)) {
    filter.price = {};
    if (Number.isFinite(parsedMin)) filter.price.$gte = Math.max(0, parsedMin);
    if (Number.isFinite(parsedMax)) filter.price.$lte = Math.max(0, parsedMax);
  }

  if (inStock === 'true' || inStock === true) {
    filter.stock = { $gt: 0 };
  }

  return filter;
};

async function findRelaxedAlternatives({ category, minPrice, maxPrice }) {
  const relaxedFilter = { stock: { $gt: 0 } };
  if (category && category !== 'all') {
    relaxedFilter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
  }
  if (Number.isFinite(Number(maxPrice))) {
    relaxedFilter.price = { $lte: Math.round(Number(maxPrice) * 1.25) };
  }
  if (Number.isFinite(Number(minPrice))) {
    relaxedFilter.price = { ...(relaxedFilter.price || {}), $gte: Math.max(0, Math.round(Number(minPrice) * 0.75)) };
  }

  const chain = Product.find(relaxedFilter);
  if (chain && typeof chain.sort === 'function') {
    const docs = await chain.sort({ rating: -1, numReviews: -1 }).limit(4).lean();
    if (docs.length) return formatProducts(docs);
  }
  return [];
}

/**
 * @swagger
 * /api/search:
 *   get:
 *     summary: Hybrid Vector + Keyword Product Search with Filters and Zero-Result Rescue
 *     tags: [Search]
 */
router.get('/', async (req, res) => {
  const startedAt = Date.now();
  try {
    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const trimmedQuery = query.trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const { category, minPrice, maxPrice, inStock } = req.query;
    const hasExtraFilters = Boolean(
      (category && category !== 'all') ||
        (minPrice !== undefined && minPrice !== '') ||
        (maxPrice !== undefined && maxPrice !== '') ||
        inStock === 'true'
    );

    // Fast path: no text query
    if (!trimmedQuery) {
      const filter = buildSearchFilter('', { category, minPrice, maxPrice, inStock });
      const [products, total] = await Promise.all([
        Product.find(filter).skip(skip).limit(limit).lean(),
        Product.countDocuments(filter),
      ]);
      return res.json({
        products: formatProducts(products),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) || 0 },
      });
    }

    const canUseVectorSearch = Boolean(process.env.GOOGLE_AI_API_KEY && process.env.PINECONE_API_KEY && process.env.PINECONE_HOST);

    if (canUseVectorSearch) {
      try {
        const vector = await embedText(trimmedQuery, {
          taskType: EMBEDDING_TASK_TYPES?.RETRIEVAL_QUERY,
        });

        if (vector) {
          const topK = Math.max(limit * page, 50);
          const { matches = [] } = await queryByVector(vector, topK);
          const mongoIds = matches.map(m => m?.metadata?.mongoId).filter(Boolean);

          if (mongoIds.length > 0) {
            const extraFilter = hasExtraFilters ? buildSearchFilter('', { category, minPrice, maxPrice, inStock }) : {};
            const matchedDocs = await Product.find({ _id: { $in: mongoIds }, ...extraFilter }).lean();
            const idToProduct = new Map(matchedDocs.map(p => [p._id.toString(), p]));
            const orderedVectorDocs = mongoIds.map(id => idToProduct.get(id)).filter(Boolean);

            let keywordDocs = [];
            try {
              const textFilter = buildSearchFilter(trimmedQuery, { category, minPrice, maxPrice, inStock });
              const kwChain = Product.find(textFilter);
              if (kwChain && typeof kwChain.limit === 'function') {
                keywordDocs = await kwChain.limit(topK).lean();
              }
            } catch (_kwErr) {
              keywordDocs = [];
            }

            const fusedMatches = fuseHybridResults(orderedVectorDocs, keywordDocs);

            if (fusedMatches.length > 0) {
              const total = fusedMatches.length;
              const pageDocs = fusedMatches.slice(skip, skip + limit);
              recordTelemetry({
                feature: 'search',
                query: trimmedQuery,
                latencyMs: Date.now() - startedAt,
                usedAi: true,
                zeroResults: false,
              });
              return res.json({
                products: formatProducts(pageDocs),
                pagination: { page, limit, total, pages: Math.ceil(total / limit) || 0 },
                mode: keywordDocs.length > 0 ? 'hybrid-rrf-vector' : hasExtraFilters ? 'hybrid-filtered-vector' : 'semantic-vector',
              });
            }
          }
        }
      } catch (error) {
        console.warn('Vector search unavailable, falling back to text search:', error.message || error);
      }
    }

    // Safe escaped regex search fallback
    const filter = buildSearchFilter(trimmedQuery, { category, minPrice, maxPrice, inStock });
    const [products, total] = await Promise.all([
      Product.find(filter).skip(skip).limit(limit).lean(),
      Product.countDocuments(filter),
    ]);

    const formatted = formatProducts(products);
    if (formatted.length === 0) {
      const relaxedAlternatives = await findRelaxedAlternatives({ category, minPrice, maxPrice }).catch(() => []);
      recordTelemetry({
        feature: 'search',
        query: trimmedQuery,
        latencyMs: Date.now() - startedAt,
        usedAi: false,
        fallback: canUseVectorSearch,
        zeroResults: true,
      });
      return res.json({
        products: [],
        relaxedAlternatives,
        pagination: { page, limit, total: 0, pages: 0 },
      });
    }

    recordTelemetry({
      feature: 'search',
      query: trimmedQuery,
      latencyMs: Date.now() - startedAt,
      usedAi: false,
      fallback: canUseVectorSearch,
      zeroResults: false,
    });
    return res.json({
      products: formatted,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 0 },
    });
  } catch (error) {
    console.error('Error searching products:', error);
    res.status(500).json({ error: 'An error occurred during the search.' });
  }
});

module.exports = router;
