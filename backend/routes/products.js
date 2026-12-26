require('dotenv').config();
const express = require('express');
const router = express.Router();
const Product = require('../models/product');
const Order = require('../models/order');

const { queryById: queryPineconeById, queryByVector: queryPineconeByVector, fetchVectors: fetchPineconeVectors } = require('../pineconeClient');
const { ensureProductSyncedWithPinecone, removeProductFromPinecone } = require('../services/pineconeSync');
const groqService = require('../services/groqService');
const { requireAuth, requireAdmin, optionalAuth } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');
const { deriveDeviceIntelligence } = require('../utils/catalogSpecs');
const { enqueueOrRun } = require('../services/queueService');

const BUNDLE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const reviewLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: 'Too many review submissions. Please try again shortly.',
});

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toIdString = value => {
  if (value && typeof value.toString === 'function') return value.toString();
  if (value === undefined || value === null) return '';
  return String(value);
};

const FALLBACK_POOL_LIMIT = 150;

const RANK_SORT = { rating: -1, numReviews: -1, createdAt: -1 };

const normalizeProduct = product => ({
  id: product._id,
  name: product.name,
  description: product.description,
  price: product.price,
  category: product.category,
  image: product.image,
  brand: product.brand,
  stock: product.stock,
  rating: product.rating,
  numReviews: product.numReviews,
  createdAt: product.createdAt,
});

const tokenize = text =>
  (text || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const jaccardSimilarity = (aTokens, bTokens) => {
  if (!aTokens.length || !bTokens.length) return 0;
  const setA = new Set(aTokens);
  const setB = new Set(bTokens);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const unionSize = new Set([...setA, ...setB]).size;
  return unionSize === 0 ? 0 : intersection / unionSize;
};

const priceAffinity = (base, candidate) => {
  if (typeof base.price !== 'number' || typeof candidate.price !== 'number') return 0;
  const diff = Math.abs(base.price - candidate.price);
  const maxPrice = Math.max(base.price, candidate.price, 1);
  return 1 - Math.min(diff / maxPrice, 1);
};

const computeSimilarityScore = (base, candidate) => {
  let score = 0;

  if (base.category && candidate.category && base.category === candidate.category) score += 3;
  if (base.brand && candidate.brand && base.brand === candidate.brand) score += 2;

  const nameSim = jaccardSimilarity(tokenize(base.name), tokenize(candidate.name));
  const descSim = jaccardSimilarity(tokenize(base.description), tokenize(candidate.description));

  score += nameSim * 3;
  score += descSim;
  score += priceAffinity(base, candidate) * 2;

  return score;
};

const buildCandidatePool = async (excludeIds, filter = {}) => {
  const excludedArray = Array.from(excludeIds);
  const primary = await Product.find({
    _id: { $nin: excludedArray },
    ...filter,
  })
    .limit(FALLBACK_POOL_LIMIT)
    .lean();

  if (!filter.category || primary.length >= 5) {
    return primary;
  }

  const primaryIds = new Set([...excludedArray, ...primary.map(doc => String(doc._id))]);
  const supplemental = await Product.find({ _id: { $nin: Array.from(primaryIds) } })
    .limit(FALLBACK_POOL_LIMIT)
    .lean();

  const merged = new Map();
  for (const doc of [...primary, ...supplemental]) {
    merged.set(String(doc._id), doc);
  }
  return Array.from(merged.values());
};

const fetchBackupProducts = async (excludeIds, limit) => {
  const excludedArray = Array.from(excludeIds);
  const candidates = await Product.find({ _id: { $nin: excludedArray } })
    .sort(RANK_SORT)
    .limit(limit)
    .lean();

  if (candidates.length) {
    return candidates;
  }

  return Product.find().sort(RANK_SORT).limit(limit).lean();
};

const fallbackSimilarProducts = async (product, limit = 5) => {
  const excludeIds = new Set([String(product._id)]);
  const filter = product.category ? { category: product.category } : {};
  const pool = await buildCandidatePool(excludeIds, filter);
  if (!pool.length) {
    const backups = await fetchBackupProducts(excludeIds, limit);
    if (backups.length) return backups.map(normalizeProduct);
    return [normalizeProduct(product)];
  }

  const scored = pool.map(candidate => ({ candidate, score: computeSimilarityScore(product, candidate) })).sort((a, b) => b.score - a.score);

  const results = [];
  const seen = new Set();
  for (const { candidate } of scored) {
    const key = String(candidate._id);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(candidate);
    if (results.length >= limit) break;
  }

  if (results.length) {
    return results.map(normalizeProduct);
  }

  const backups = await fetchBackupProducts(excludeIds, limit);
  if (backups.length) {
    return backups.map(normalizeProduct);
  }

  return [normalizeProduct(product)];
};

const fallbackRecommendationsForGroup = async (products, limit = 10) => {
  const excludeIds = new Set(products.map(p => String(p._id)));
  const categories = products.map(p => p.category).filter(Boolean);
  const filter = categories.length ? { category: { $in: Array.from(new Set(categories)) } } : {};
  const pool = await buildCandidatePool(excludeIds, filter);
  if (!pool.length) {
    const backups = await fetchBackupProducts(excludeIds, limit);
    if (backups.length) return backups.map(normalizeProduct);
    return products.map(normalizeProduct).slice(0, limit);
  }

  const scored = pool
    .map(candidate => {
      let bestScore = 0;
      for (const base of products) {
        bestScore = Math.max(bestScore, computeSimilarityScore(base, candidate));
      }
      return { candidate, score: bestScore };
    })
    .sort((a, b) => b.score - a.score);

  const results = [];
  const seen = new Set();
  for (const { candidate } of scored) {
    const key = String(candidate._id);
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(candidate);
    if (results.length >= limit) break;
  }

  if (results.length) {
    return results.map(normalizeProduct);
  }

  const backups = await fetchBackupProducts(excludeIds, limit);
  if (backups.length) {
    return backups.map(normalizeProduct);
  }

  return products.map(normalizeProduct).slice(0, limit);
};

const loadNormalizedProductsByIds = async ids => {
  const uniqueIds = Array.from(new Set(ids.map(toIdString))).filter(Boolean);
  if (!uniqueIds.length) return [];

  const docs = await Product.find({ _id: { $in: uniqueIds } }).lean();
  const docMap = new Map(docs.map(doc => [doc._id.toString(), doc]));

  return uniqueIds
    .map(id => docMap.get(id))
    .filter(Boolean)
    .map(normalizeProduct);
};

const getMongoIdFromMatch = match => {
  if (!match) return null;
  if (match.metadata && match.metadata.mongoId) return match.metadata.mongoId;
  return match.id || null;
};

const pineconeSimilarRecommendations = async (product, limit = 5) => {
  const baseId = toIdString(product.pineconeId || product._id);
  if (!baseId) return [];

  try {
    let result;
    try {
      result = await queryPineconeById(baseId, limit + 3);
    } catch (err) {
      console.warn('Pinecone similar initial query failed, retrying after resync:', err.message || err);
    }

    if (!result || !Array.isArray(result.matches) || !result.matches.length) {
      try {
        await ensureProductSyncedWithPinecone(product);
        result = await queryPineconeById(baseId, limit + 3);
      } catch (err) {
        console.error('Pinecone similar re-sync failed:', err);
        return [];
      }
    }

    const matches = Array.isArray(result?.matches) ? result.matches : [];
    const seen = new Set([baseId]);
    const orderedIds = [];

    for (const match of matches) {
      const mongoId = getMongoIdFromMatch(match);
      if (!mongoId || seen.has(mongoId)) continue;
      seen.add(mongoId);
      orderedIds.push(mongoId);
      if (orderedIds.length >= limit) break;
    }

    return loadNormalizedProductsByIds(orderedIds);
  } catch (err) {
    console.error('Pinecone similar lookup failed:', err);
    return [];
  }
};

const pineconeGroupRecommendations = async (products, limit = 10) => {
  if (!products.length) return [];

  try {
    const baseIds = products.map(product => toIdString(product.pineconeId || product._id)).filter(Boolean);
    if (!baseIds.length) return [];

    const productMap = new Map(baseIds.map((id, idx) => [id, products[idx]]));

    let vectorMap = {};
    try {
      vectorMap = await fetchPineconeVectors(baseIds);
    } catch (err) {
      console.warn('Pinecone vector fetch failed:', err.message || err);
      vectorMap = {};
    }

    const missingIds = baseIds.filter(id => {
      const values = vectorMap?.[id]?.values;
      return !Array.isArray(values) || !values.length;
    });

    if (missingIds.length) {
      for (const id of missingIds) {
        const product = productMap.get(id);
        if (!product) continue;
        try {
          await ensureProductSyncedWithPinecone(product);
        } catch (err) {
          console.error('Pinecone re-sync for base product failed:', err);
        }
      }

      try {
        vectorMap = await fetchPineconeVectors(baseIds);
      } catch (err) {
        console.error('Pinecone vector refetch failed:', err);
        vectorMap = {};
      }
    }

    const vectors = baseIds.map(id => vectorMap?.[id]?.values).filter(vec => Array.isArray(vec) && vec.length);

    if (!vectors.length) return [];

    const dim = vectors[0].length;
    const centroid = Array(dim).fill(0);
    for (const vec of vectors) {
      for (let i = 0; i < dim; i += 1) centroid[i] += vec[i];
    }
    for (let i = 0; i < dim; i += 1) centroid[i] /= vectors.length;

    const { matches = [] } = await queryPineconeByVector(centroid, limit + baseIds.length + 3);
    const exclude = new Set(baseIds);
    const seen = new Set(baseIds);
    const orderedIds = [];
    for (const match of matches) {
      const mongoId = getMongoIdFromMatch(match);
      if (!mongoId || exclude.has(mongoId) || seen.has(mongoId)) continue;
      seen.add(mongoId);
      orderedIds.push(mongoId);
      if (orderedIds.length >= limit) break;
    }

    return loadNormalizedProductsByIds(orderedIds);
  } catch (err) {
    console.error('Pinecone group lookup failed:', err);
    return [];
  }
};

/**
 * @swagger
 * components:
 *   schemas:
 *     Product:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           description: The auto-generated id of the product
 *         name:
 *           type: string
 *           description: The name of the product
 *         description:
 *           type: string
 *           description: The description of the product
 *         price:
 *           type: number
 *           description: The price of the product
 *         category:
 *           type: string
 *           description: The category of the product
 *         image:
 *           type: string
 *           description: The image URL of the product
 *         brand:
 *           type: string
 *           description: The brand of the product
 *         stock:
 *           type: number
 *           description: The available stock of the product
 *         rating:
 *           type: number
 *           description: The rating of the product
 *         numReviews:
 *           type: number
 *           description: The number of reviews of the product
 *         createdAt:
 *           type: string
 *           format: date-time
 *           description: The date and time the product was created
 *       example:
 *         id: "66d9e7ee8bf3a567a5efe26b"
 *         name: "Product Name"
 *         description: "Product Description"
 *         price: 19.99
 *         category: "Electronics"
 *         image: "https://example.com/product.jpg"
 *         brand: "Brand Name"
 *         stock: 10
 *         rating: 4.5
 *         numReviews: 10
 *         createdAt: "2022-01-01T00:00:00.000Z"
 */

/**
 * @swagger
 * /api/products:
 *   get:
 *     summary: Returns the list of all products
 *     tags: [Products]
 *     responses:
 *       200:
 *         description: The list of products
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Product'
 */
router.get('/', async (req, res) => {
  try {
    const hasPaginationOrFilter =
      req.query.page !== undefined ||
      req.query.limit !== undefined ||
      req.query.category !== undefined ||
      req.query.inStock !== undefined ||
      req.query.featured !== undefined ||
      req.query.sort !== undefined;

    if (!hasPaginationOrFilter) {
      const query = Product.find();
      const rawProducts = typeof query?.limit === 'function' ? await query.limit(200) : await query;
      const formattedProducts = (rawProducts || []).map(product => ({
        ...(typeof product.toObject === 'function' ? product.toObject() : product),
        id: product._id,
      }));
      return res.json(formattedProducts);
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const skip = (page - 1) * limit;

    const filter = {};
    if (req.query.category && req.query.category !== 'all') {
      filter.category = new RegExp(`^${escapeRegex(String(req.query.category).trim())}$`, 'i');
    }
    if (req.query.inStock === 'true') {
      filter.stock = { $gt: 0 };
    }
    if (req.query.featured === 'true') {
      filter.$or = [{ isFeatured: true }, { rating: { $gte: 4.5 } }];
    }

    let sortObj = { createdAt: -1 };
    switch (req.query.sort) {
      case 'priceLow':
        sortObj = { price: 1 };
        break;
      case 'priceHigh':
        sortObj = { price: -1 };
        break;
      case 'rating':
        sortObj = { rating: -1, numReviews: -1 };
        break;
      default:
        break;
    }

    const [products, total] = await Promise.all([Product.find(filter).sort(sortObj).skip(skip).limit(limit).lean(), Product.countDocuments(filter)]);

    return res.json({
      products: products.map(p => ({ ...p, id: p._id })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 0 },
    });
  } catch (err) {
    return res.status(500).send('Server error');
  }
});

router.get('/categories', async (_req, res) => {
  try {
    const rawCategories = await Product.distinct('category');
    const categories = (rawCategories || [])
      .map(c => String(c || '').trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));
    return res.json({ categories });
  } catch (_err) {
    return res.status(500).json({ error: 'Unable to load product categories.' });
  }
});

router.post('/validate', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 50) : [];
    if (!rawIds.length) return res.json({ products: [] });
    const docs = await Product.find({ _id: { $in: rawIds } })
      .select('_id name price stock image category')
      .lean();
    return res.json({
      products: docs.map(p => ({ ...p, id: p._id })),
    });
  } catch (_err) {
    return res.status(500).json({ error: 'Unable to validate cart products.' });
  }
});

/**
 * @swagger
 * /api/products:
 *   post:
 *     summary: Create a new product (Admin only)
 *     tags: [Products]
 */
router.post('/', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, description, price, category, image, brand, stock } = req.body || {};
    if (!name || !description || price === undefined || !category || !image) {
      return res.status(400).json({ error: 'name, description, price, category, and image are required.' });
    }
    const numericPrice = Number(price);
    const numericStock = stock !== undefined ? Number(stock) : 0;
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ error: 'price must be a non-negative number.' });
    }
    if (!Number.isFinite(numericStock) || numericStock < 0) {
      return res.status(400).json({ error: 'stock must be a non-negative number.' });
    }

    const created = await Product.create({
      name: String(name).trim(),
      description: String(description).trim(),
      price: numericPrice,
      category: String(category).trim().toLowerCase(),
      image: String(image).trim(),
      brand: brand ? String(brand).trim() : undefined,
      stock: Math.floor(numericStock),
    });

    enqueueOrRun('vector-sync', 'upsert-product', { productId: String(created._id) }, () => ensureProductSyncedWithPinecone(created)).catch(() => null);

    return res.status(201).json({ ...created.toObject(), id: created._id });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'A product with this name already exists.' });
    }
    return res.status(500).json({ error: 'Failed to create product.' });
  }
});

router.put('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const allowedFields = ['name', 'description', 'price', 'category', 'image', 'brand', 'stock'];
    const updates = {};
    for (const field of allowedFields) {
      if (req.body?.[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }
    if (updates.price !== undefined && (!Number.isFinite(Number(updates.price)) || Number(updates.price) < 0)) {
      return res.status(400).json({ error: 'price must be a non-negative number.' });
    }
    if (updates.stock !== undefined && (!Number.isFinite(Number(updates.stock)) || Number(updates.stock) < 0)) {
      return res.status(400).json({ error: 'stock must be a non-negative number.' });
    }

    const updated = await Product.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true, runValidators: true });
    if (!updated) {
      return res.status(404).json({ error: 'Product not found' });
    }
    enqueueOrRun('vector-sync', 'upsert-product', { productId: String(updated._id) }, () => ensureProductSyncedWithPinecone(updated)).catch(() => null);
    return res.json({ ...updated.toObject(), id: updated._id });
  } catch (err) {
    if (err?.name === 'CastError') {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.status(500).json({ error: 'Failed to update product.' });
  }
});

router.delete('/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const deleted = await Product.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Product not found' });
    }
    enqueueOrRun('vector-sync', 'delete-product', { productId: String(deleted._id) }, () => removeProductFromPinecone(deleted._id)).catch(() => null);
    return res.json({ message: 'Product deleted', id: deleted._id });
  } catch (err) {
    if (err?.name === 'CastError') {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.status(500).json({ error: 'Failed to delete product.' });
  }
});

/**
 * @swagger
 * /api/products/{id}/similar:
 *   get:
 *     summary: Get recommended similar products for a given product ID
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The MongoDB product _id
 *     responses:
 *       200:
 *         description: A list of similar products
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Product'
 *       404:
 *         description: Product not found or not indexed for recommendations
 *       500:
 *         description: Server error
 */
router.get('/:id/similar', async (req, res) => {
  try {
    const prod = await Product.findById(req.params.id).lean();
    if (!prod) {
      return res.status(404).json({ message: 'Product not found' });
    }

    let recommendations = await pineconeSimilarRecommendations(prod, 5);
    if (!recommendations.length) {
      recommendations = await fallbackSimilarProducts(prod);
    }

    res.json(recommendations);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @swagger
 * /api/products/recommendations:
 *   post:
 *     summary: Get recommendations based on multiple products
 *     tags: [Products]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               ids:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Array of MongoDB product _id strings
 *             example:
 *               ids: ["607d1f77bcf86cd799439011","607d1f77bcf86cd799439022"]
 *     responses:
 *       200:
 *         description: A list of recommended products
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Product'
 *       400:
 *         description: Bad request (missing or invalid ids)
 *       500:
 *         description: Server error
 */
router.post('/recommendations', async (req, res) => {
  try {
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Request body must have a non-empty array of ids' });
    }

    const docs = await Product.find({ _id: { $in: ids } }).lean();
    if (docs.length === 0) {
      return res.status(400).json({ message: 'No products found for provided ids' });
    }

    let recommendations = await pineconeGroupRecommendations(docs, 10);
    if (!recommendations.length) {
      recommendations = await fallbackRecommendationsForGroup(docs);
    }

    res.json(recommendations);
  } catch (err) {
    console.error('Error in /recommendations:', err);
    res.status(500).json({ message: 'Server error' });
  }
});

/**
 * @swagger
 * /api/products/{id}:
 *   get:
 *     summary: Get a product by id
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The product id
 *     responses:
 *       200:
 *         description: The product description by id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Product'
 *       404:
 *         description: Product not found
 */
router.get('/:id', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).send('Product not found');
    }
    res.json(product);
  } catch (err) {
    if (err?.name === 'CastError') {
      return res.status(404).send('Product not found');
    }
    res.status(500).send('Server error');
  }
});

/**
 * @swagger
 * /api/products/category/{category}:
 *   get:
 *     summary: Get products by category
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: category
 *         schema:
 *           type: string
 *         required: true
 *         description: The product category
 *     responses:
 *       200:
 *         description: The products by category
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Product'
 */
router.get('/category/:category', async (req, res) => {
  try {
    const products = await Product.find({ category: req.params.category });
    res.json(products);
  } catch (err) {
    res.status(500).send('Server error');
  }
});

/**
 * @swagger
 * /api/products/{id}/rating:
 *   put:
 *     summary: Update the product rating
 *     tags: [Products]
 *     parameters:
 *       - in: path
 *         name: id
 *         schema:
 *           type: string
 *         required: true
 *         description: The product id
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               rating:
 *                 type: number
 *                 description: The new rating for the product
 *     responses:
 *       200:
 *         description: The updated product
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Product'
 *       404:
 *         description: Product not found
 */
router.put('/:id/rating', reviewLimiter, async (req, res) => {
  try {
    const rating = Number(req.body?.rating);
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be a number between 1 and 5.' });
    }

    const product = await Product.findById(req.params.id);

    if (!product) {
      return res.status(404).send('Product not found');
    }

    // Calculate new average rating
    const newNumReviews = product.numReviews + 1;
    const newRatingSum = product.rating * product.numReviews + rating;
    const newAverageRating = newRatingSum / newNumReviews;

    // Update product with the new average rating and review count
    product.rating = newAverageRating;
    product.numReviews = newNumReviews;

    await product.save();
    res.json(product);
  } catch (err) {
    if (err?.name === 'CastError') {
      return res.status(404).send('Product not found');
    }
    res.status(500).send('Server error');
  }
});

/**
 * @swagger
 * /api/products/{id}/reviews:
 *   post:
 *     summary: Add a review and generate AI summary
 *     tags: [Products]
 */
router.post('/:id/reviews', reviewLimiter, optionalAuth, async (req, res) => {
  try {
    const rating = Number(req.body?.rating);
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim().slice(0, 80) : '';

    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
    }
    if (!comment || comment.length > 1500) {
      return res.status(400).json({ error: 'Review comment is required and must be under 1500 characters.' });
    }
    if (typeof groqService.checkReviewQuality === 'function') {
      const moderation = groqService.checkReviewQuality(comment);
      if (!moderation.valid) {
        return res.status(400).json({ error: moderation.reason });
      }
    }

    const product = await Product.findById(req.params.id);

    if (!product) {
      return res.status(404).send('Product not found');
    }

    let verifiedPurchase = false;
    if (req.user?.id) {
      verifiedPurchase = Boolean(
        await Order.exists({
          userId: req.user.id,
          'items.productId': product._id,
        }).catch(() => false)
      );
    }

    const review = {
      userId: req.user?.id || undefined,
      rating,
      comment,
      userName: userName || 'Anonymous',
      verifiedPurchase,
    };
    product.reviews.push(review);

    const newNumReviews = product.reviews.length;
    const newRatingSum = product.reviews.reduce((sum, r) => sum + r.rating, 0);
    product.rating = newRatingSum / newNumReviews;
    product.numReviews = newNumReviews;

    await product.save();
    res.json(product);

    if (product.reviews.length >= 2) {
      enqueueOrRun('ai-enrichment', 'enrich-product-reviews', { productId: String(product._id) }, async () => {
        const summary = await groqService.summarizeReviews(product.reviews).catch(() => null);
        if (summary) {
          await Product.updateOne({ _id: product._id }, { $set: { aiReviewSummary: summary } });
        }
        if (typeof groqService.generateProductInsights === 'function') {
          const { insights } = await groqService.generateProductInsights({ product, reviews: product.reviews }).catch(() => ({}));
          if (insights) {
            await Product.updateOne({ _id: product._id }, { $set: { aiInsights: { ...insights, updatedAt: new Date() } } });
          }
        }
      }).catch(err => console.error('Background enrichment scheduling failed:', err));
    }
    return undefined;
  } catch (err) {
    if (res.headersSent) {
      return undefined;
    }
    if (err?.name === 'CastError') {
      return res.status(404).send('Product not found');
    }
    console.error(err);
    return res.status(500).send('Server error');
  }
});

/**
 * @swagger
 * /api/products/{id}/bundle:
 *   get:
 *     summary: Get cached AI-recommended complementary bundle for a product
 *     tags: [Products]
 */
router.get('/:id/bundle', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).send('Product not found');

    const hasFreshCache =
      Array.isArray(product.aiBundleIds) &&
      product.aiBundleIds.length > 0 &&
      product.aiBundleUpdatedAt &&
      Date.now() - new Date(product.aiBundleUpdatedAt).getTime() < BUNDLE_CACHE_TTL_MS;

    if (hasFreshCache) {
      const cachedProducts = await Product.find({
        _id: { $in: product.aiBundleIds },
        stock: { $gt: 0 },
      }).lean();
      if (cachedProducts.length > 0) {
        return res.json(cachedProducts.map(normalizeProduct));
      }
    }

    let bundleProducts = [];
    const recommendedCategories = await groqService.recommendBundleCategories(product.name, product.category);
    if (recommendedCategories && recommendedCategories.length > 0) {
      const regexCategories = recommendedCategories.map(c => new RegExp(escapeRegex(c), 'i'));
      bundleProducts = await Product.find({
        _id: { $ne: product._id },
        stock: { $gt: 0 },
        $or: [{ category: { $in: regexCategories } }, { name: { $in: regexCategories } }],
      })
        .limit(3)
        .lean();
    }

    if (bundleProducts.length === 0) {
      bundleProducts = await Product.find({
        _id: { $ne: product._id },
        category: { $ne: product.category },
        stock: { $gt: 0 },
      })
        .sort(RANK_SORT)
        .limit(3)
        .lean();
    }

    if (bundleProducts.length > 0) {
      await Product.updateOne(
        { _id: product._id },
        {
          $set: {
            aiBundleIds: bundleProducts.map(item => item._id),
            aiBundleUpdatedAt: new Date(),
          },
        }
      ).catch(err => console.warn('Bundle cache update skipped:', err.message));
    }

    return res.json(bundleProducts.map(normalizeProduct));
  } catch (err) {
    if (err?.name === 'CastError') {
      return res.status(404).send('Product not found');
    }
    console.error(err);
    return res.status(500).send('Server error');
  }
});

/**
 * @swagger
 * /api/products/{id}/insights:
 *   get:
 *     summary: Get structured specs and "Should You Buy This?" Regret Predictor insights
 *     tags: [Products]
 */
router.get('/:id/insights', async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).lean();
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const derived = deriveDeviceIntelligence(product);
    const hasFreshInsights =
      product.aiInsights?.bestFitFor?.length &&
      product.aiInsights?.updatedAt &&
      Date.now() - new Date(product.aiInsights.updatedAt).getTime() < BUNDLE_CACHE_TTL_MS;

    if (hasFreshInsights) {
      return res.json({
        productId: String(product._id),
        deviceRole: derived.deviceRole,
        specs: derived.specs,
        aiInsights: product.aiInsights,
        usedAi: true,
      });
    }

    const { insights, usedAi } =
      typeof groqService.generateProductInsights === 'function'
        ? await groqService.generateProductInsights({ product, reviews: product.reviews || [] })
        : { insights: derived.aiInsights, usedAi: false };

    if (usedAi) {
      await Product.updateOne(
        { _id: product._id },
        {
          $set: {
            deviceRole: derived.deviceRole,
            specs: derived.specs,
            aiInsights: { ...insights, updatedAt: new Date() },
          },
        }
      ).catch(() => null);
    }

    return res.json({
      productId: String(product._id),
      deviceRole: derived.deviceRole,
      specs: derived.specs,
      aiInsights: insights,
      usedAi,
    });
  } catch (err) {
    if (err?.name === 'CastError') {
      return res.status(404).json({ error: 'Product not found' });
    }
    console.error('Error getting product insights:', err);
    return res.status(500).json({ error: 'Unable to load product buying insights.' });
  }
});

module.exports = router;
