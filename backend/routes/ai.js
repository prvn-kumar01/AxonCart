const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const Product = require('../models/product');
const Order = require('../models/order');
const User = require('../models/user');
const Conversation = require('../models/conversation');
const { embedText, EMBEDDING_TASK_TYPES } = require('../services/embeddingService');
const { queryByVector } = require('../pineconeClient');
const { getCachedJson, setCachedJson } = require('../services/redisClient');
const { recordTelemetry } = require('../services/telemetryService');
const { PROMPT_VERSIONS, getSemanticCachedResponse, setSemanticCachedResponse } = require('../services/aiResilience');
const {
  shoppingAssistantReply,
  compareProductsWithAi,
  runCompareDebate,
  buildSetupLoadout,
  buildSetupLoadoutWithCritic,
  explainSetupCompatibility,
  analyzeGearImage,
  analyzeWorkspacePhoto,
  transcribeVoiceAudio,
  generateDeviceSupport,
  runShoppingAgent,
} = require('../services/groqService');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');
const { applyDerivedIntelligence, checkDeterministicCompatibility, inferDeviceRole } = require('../utils/catalogSpecs');

const router = express.Router();

const aiLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 40,
  message: 'AI assistant rate limit reached. Please wait a few minutes.',
});

const aiDailyAccountLimiter = createRateLimiter({
  windowMs: 24 * 60 * 60 * 1000,
  max: Number(process.env.AI_USER_DAILY_CAP) || 250,
  keyGenerator: req => req.user?.id || req.ip || 'anonymous',
  message: 'Daily AI assistant quota reached for this account. Standard search remains available.',
});

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'for',
  'to',
  'of',
  'in',
  'on',
  'with',
  'and',
  'or',
  'is',
  'are',
  'me',
  'my',
  'i',
  'need',
  'want',
  'looking',
  'find',
  'show',
  'best',
  'good',
  'under',
  'below',
  'less',
  'than',
  'budget',
  'around',
  'please',
  'suggest',
  'recommend',
  'can',
  'you',
]);

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function formatCandidateProduct(p) {
  const enriched = applyDerivedIntelligence(p);
  return {
    id: String(enriched._id || enriched.id),
    _id: String(enriched._id || enriched.id),
    name: enriched.name,
    price: enriched.price,
    category: enriched.category,
    deviceRole: enriched.deviceRole,
    specs: enriched.specs,
    brand: enriched.brand,
    image: enriched.image,
    stock: enriched.stock,
    rating: enriched.rating,
    numReviews: enriched.numReviews,
    description: enriched.description,
  };
}

function parseShoppingIntent(message) {
  const text = String(message || '').trim();
  const maxPriceMatch = text.match(/(?:under|below|max|budget|less than|<=?)\s*\$?\s*(\d{2,6})/i);
  const minPriceMatch = text.match(/(?:above|over|min|more than|>=?)\s*\$?\s*(\d{2,6})/i);

  const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1]) : null;
  const minPrice = minPriceMatch ? Number(minPriceMatch[1]) : null;

  const keywords = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(token => token.length >= 2 && !STOP_WORDS.has(token) && !/^\d+$/.test(token))
    .slice(0, 6);

  return { maxPrice, minPrice, keywords };
}

async function retrieveCandidateProducts(message, limit = 5, extraFilter = {}) {
  const { maxPrice, minPrice, keywords } = parseShoppingIntent(message);

  const priceFilter = {};
  if (Number.isFinite(minPrice)) priceFilter.$gte = minPrice;
  if (Number.isFinite(maxPrice)) priceFilter.$lte = maxPrice;

  const baseFilter = { stock: { $gt: 0 }, ...extraFilter };
  if (Object.keys(priceFilter).length) {
    baseFilter.price = { ...(baseFilter.price || {}), ...priceFilter };
  }

  if (process.env.GOOGLE_AI_API_KEY && process.env.PINECONE_API_KEY && process.env.PINECONE_HOST) {
    try {
      const vector = await embedText(message, { taskType: EMBEDDING_TASK_TYPES?.RETRIEVAL_QUERY });
      if (vector) {
        const { matches = [] } = await queryByVector(vector, 20);
        const ids = matches.map(m => m?.metadata?.mongoId).filter(Boolean);
        if (ids.length) {
          const docs = await Product.find({ _id: { $in: ids }, ...baseFilter }).lean();
          const docMap = new Map(docs.map(d => [String(d._id), d]));
          const ordered = ids
            .map(id => docMap.get(String(id)))
            .filter(Boolean)
            .slice(0, limit);
          if (ordered.length) {
            return ordered;
          }
        }
      }
    } catch (err) {
      console.warn('AI vector retrieval skipped:', err.message || err);
    }
  }

  if (keywords.length) {
    const keywordRegexes = keywords.map(kw => new RegExp(escapeRegex(kw), 'i'));
    const keywordMatches = await Product.find({
      ...baseFilter,
      $or: [
        { name: { $in: keywordRegexes } },
        { description: { $in: keywordRegexes } },
        { category: { $in: keywordRegexes } },
        { brand: { $in: keywordRegexes } },
      ],
    })
      .sort({ rating: -1, numReviews: -1 })
      .limit(limit)
      .lean();

    if (keywordMatches.length) {
      return keywordMatches;
    }
  }

  return Product.find(baseFilter).sort({ rating: -1, numReviews: -1 }).limit(limit).lean();
}

async function resolveOwnedGear(req) {
  const clientGear = Array.isArray(req.body?.ownedGear) ? req.body.ownedGear : null;
  if (clientGear && clientGear.length) {
    return clientGear.slice(0, 12).map(g => ({
      label: String(g?.label || g?.name || '')
        .trim()
        .slice(0, 100),
      deviceRole: g?.deviceRole || inferDeviceRole({ name: g?.label || g?.name }),
      brand: String(g?.brand || '').trim(),
      ecosystem: String(g?.ecosystem || 'Universal').trim(),
    }));
  }

  if (req.user?.id && typeof User.findById === 'function') {
    const userDoc = await User.findById(req.user.id)
      .select('gearLocker')
      .lean()
      .catch(() => null);
    if (Array.isArray(userDoc?.gearLocker)) {
      return userDoc.gearLocker;
    }
  }

  return [];
}

function buildLoadoutAlternatives(allInStock, chosenProduct, remainingBudget) {
  const role = inferDeviceRole(chosenProduct);
  const sameRole = allInStock.filter(p => String(p._id) !== String(chosenProduct._id) && inferDeviceRole(p) === role);

  const cheaper = sameRole.filter(p => p.price < chosenProduct.price).sort((a, b) => b.price - a.price)[0] || null;

  const upgrade =
    sameRole.filter(p => p.price > chosenProduct.price && p.price <= chosenProduct.price + remainingBudget).sort((a, b) => a.price - b.price)[0] || null;

  return {
    cheaperAlternative: cheaper ? formatCandidateProduct(cheaper) : null,
    upgradeAlternative: upgrade ? formatCandidateProduct(upgrade) : null,
  };
}

function createAgentExecutors(req, ownedGear) {
  return {
    async searchCatalog({ query = '', category = '', minPrice, maxPrice }) {
      const extraFilter = {};
      if (category && category !== 'all') {
        extraFilter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
      }
      if (Number.isFinite(Number(minPrice)) || Number.isFinite(Number(maxPrice))) {
        extraFilter.price = {};
        if (Number.isFinite(Number(minPrice))) extraFilter.price.$gte = Math.max(0, Number(minPrice));
        if (Number.isFinite(Number(maxPrice))) extraFilter.price.$lte = Math.max(0, Number(maxPrice));
      }
      const docs = await retrieveCandidateProducts(query, 5, extraFilter);
      return docs.map(formatCandidateProduct);
    },

    async buildLoadout({ mission, budget }) {
      const safeBudget = Math.min(25000, Math.max(100, Number(budget) || 1500));
      const allInStock = await Product.find({ stock: { $gt: 0 } })
        .sort({ rating: -1, numReviews: -1 })
        .limit(30)
        .lean();
      const { plan } = await buildSetupLoadout({
        mission,
        budget: safeBudget,
        candidates: allInStock,
        ownedGear,
      });
      const productMap = new Map(allInStock.map(p => [String(p._id), p]));
      const items = plan.slots
        .map(s => productMap.get(String(s.productId)))
        .filter(Boolean)
        .map(formatCandidateProduct);
      const totalPrice = items.reduce((sum, p) => sum + (p.price || 0), 0);
      return { plan, items, totalPrice };
    },

    async compareProducts({ query, priority = 'all' }) {
      const docs = await retrieveCandidateProducts(query, 3);
      if (docs.length < 2) {
        return { products: docs.map(formatCandidateProduct), analysis: 'Not enough matching products found to compare.' };
      }
      const products = docs.map(formatCandidateProduct);
      const result = await compareProductsWithAi({ products, priority });
      return { products, ...result };
    },

    async trackOrder({ orderNumber }) {
      if (!req.user?.id && !orderNumber) {
        return { error: 'Sign in or provide your FE-xxxxxx order number to look up an order.' };
      }
      const query = orderNumber ? { orderNumber: String(orderNumber).trim().toUpperCase() } : { userId: req.user.id };
      if (req.user?.id && orderNumber) {
        query.$or = [{ userId: req.user.id }, { email: String(req.user.email || '').toLowerCase() }];
      } else if (!req.user?.id) {
        return { error: 'Please sign in or visit Order Tracking with your email and order number for security.' };
      }

      const order = await Order.findOne(query)
        .sort({ createdAt: -1 })
        .lean()
        .catch(() => null);
      if (!order) return { error: 'No matching order found for your account.' };
      return {
        orderNumber: order.orderNumber,
        paymentStatus: order.paymentStatus,
        currentStatus: order.statusHistory?.[order.statusHistory.length - 1] || null,
        total: order.total,
        estimatedDelivery: order.estimatedDelivery,
      };
    },
  };
}

/**
 * @swagger
 * /api/ai/chat:
 *   post:
 *     summary: Grounded AI Shopping Concierge powered by live inventory
 *     tags: [AI]
 */
router.post('/chat', aiLimiter, aiDailyAccountLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const mode = req.body?.mode || 'standard';

    if (!message || message.length > 600) {
      return res.status(400).json({ error: 'Message is required and must be under 600 characters.' });
    }

    if (mode === 'agent') {
      const ownedGear = await resolveOwnedGear(req);
      const result = await runShoppingAgent({
        message,
        history,
        ownedGear,
        executors: createAgentExecutors(req, ownedGear),
      });
      recordTelemetry({
        feature: 'chat',
        query: message,
        latencyMs: Date.now() - startedAt,
        usedAi: Boolean(result?.usedAi),
        fallback: !result?.usedAi,
        userId: req.user?.id,
        promptVersion: PROMPT_VERSIONS?.agent || 'v1',
        requestId: req.requestId || '',
      });
      return res.json(result);
    }

    const canUseSemanticCache = !history.length && (process.env.NODE_ENV !== 'test' || req.body?.useCache === true);
    if (canUseSemanticCache) {
      const cachedChat = await getSemanticCachedResponse('chat', message);
      if (cachedChat) {
        recordTelemetry({
          feature: 'chat',
          query: message,
          latencyMs: Date.now() - startedAt,
          usedAi: Boolean(cachedChat.usedAi),
          fallback: !cachedChat.usedAi,
          cacheHit: true,
          userId: req.user?.id,
          promptVersion: PROMPT_VERSIONS?.chat || 'v1',
          requestId: req.requestId || '',
        });
        return res.json(cachedChat);
      }
    }

    const candidates = await retrieveCandidateProducts(message, 5);
    const formattedProducts = candidates.map(formatCandidateProduct);

    const { reply, usedAi } = await shoppingAssistantReply({
      message,
      products: formattedProducts,
      history,
    });

    if (canUseSemanticCache && formattedProducts.length) {
      setSemanticCachedResponse('chat', message, { reply, usedAi, products: formattedProducts }, 600).catch(() => null);
    }

    recordTelemetry({
      feature: 'chat',
      query: message,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      cacheHit: false,
      userId: req.user?.id,
      promptVersion: PROMPT_VERSIONS?.chat || 'v1',
      requestId: req.requestId || '',
    });

    return res.json({
      reply,
      usedAi,
      products: formattedProducts,
    });
  } catch (err) {
    console.error('AI chat error:', err);
    return res.status(500).json({ error: 'Unable to process AI shopping request right now.' });
  }
});

/**
 * @swagger
 * /api/ai/chat/stream:
 *   post:
 *     summary: SSE Streaming Tool-Calling Shopping Agent with optional persistence
 *     tags: [AI]
 */
router.post('/chat/stream', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const history = Array.isArray(req.body?.history) ? req.body.history : [];
  const conversationId = req.body?.conversationId || null;

  if (!message || message.length > 600) {
    return res.status(400).json({ error: 'Message is required and must be under 600 characters.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const sendEvent = payload => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const ownedGear = await resolveOwnedGear(req);
    const result = await runShoppingAgent({
      message,
      history,
      ownedGear,
      executors: createAgentExecutors(req, ownedGear),
      onToken: delta => sendEvent({ type: 'token', content: delta }),
    });

    let savedConversationId = conversationId;
    if (req.user?.id) {
      const userEntry = { role: 'user', content: message };
      const assistantEntry = {
        role: 'assistant',
        content: result.reply,
        products: result.products || [],
        actions: result.bundleItems?.length ? [{ type: 'bundle', items: result.bundleItems }] : [],
      };

      let convo =
        conversationId && mongoose.Types.ObjectId.isValid(conversationId) ? await Conversation.findOne({ _id: conversationId, userId: req.user.id }) : null;

      if (!convo) {
        convo = new Conversation({
          userId: req.user.id,
          title: message.slice(0, 60),
          messages: [userEntry, assistantEntry],
        });
      } else {
        convo.messages.push(userEntry, assistantEntry);
        if (convo.messages.length > 40) {
          convo.messages = convo.messages.slice(-40);
        }
      }
      await convo.save().catch(() => null);
      savedConversationId = convo?._id ? String(convo._id) : null;
    }

    recordTelemetry({
      feature: 'chat',
      query: message,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(result?.usedAi),
      fallback: !result?.usedAi,
      userId: req.user?.id,
    });

    sendEvent({
      type: 'done',
      reply: result.reply,
      usedAi: result.usedAi,
      products: result.products || [],
      bundleItems: result.bundleItems || [],
      comparison: result.comparison || null,
      orderStatus: result.orderStatus || null,
      conversationId: savedConversationId,
    });
    return res.end();
  } catch (err) {
    console.error('AI stream error:', err);
    sendEvent({ type: 'error', error: 'Streaming shopping session interrupted.' });
    return res.end();
  }
});

router.get('/conversations', requireAuth, async (req, res) => {
  try {
    const conversations = await Conversation.find({ userId: req.user.id }).sort({ updatedAt: -1 }).limit(15).lean();
    return res.json({ conversations });
  } catch (err) {
    console.error('Load conversations error:', err);
    return res.status(500).json({ error: 'Unable to load chat history.' });
  }
});

router.delete('/conversations/:id', requireAuth, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: 'Invalid conversation ID.' });
    }
    await Conversation.deleteOne({ _id: req.params.id, userId: req.user.id });
    return res.json({ deleted: true });
  } catch (err) {
    return res.status(500).json({ error: 'Unable to delete conversation.' });
  }
});

/**
 * @swagger
 * /api/ai/compare:
 *   post:
 *     summary: Compare 2-4 products using live catalog specs and AI Decision Matrix
 *     tags: [AI]
 */
router.post('/compare', aiLimiter, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { productIds, focus, priority = 'all' } = req.body || {};
    if (!Array.isArray(productIds) || productIds.length < 2 || productIds.length > 4) {
      return res.status(400).json({ error: 'Provide between 2 and 4 productIds to compare.' });
    }

    const validIds = productIds.filter(id => mongoose.Types.ObjectId.isValid(String(id)));
    if (validIds.length !== productIds.length) {
      return res.status(400).json({ error: 'All productIds must be valid IDs.' });
    }

    const docs = await Product.find({ _id: { $in: validIds } }).lean();
    if (docs.length < 2) {
      return res.status(404).json({ error: 'Could not find at least two matching products.' });
    }

    const products = docs.map(formatCandidateProduct);
    const cacheKey = `ai:compare:${crypto
      .createHash('sha1')
      .update(`${[...validIds].sort().join(',')}:${priority}:${String(focus || '')}`)
      .digest('hex')}`;

    const cachedCompare = process.env.NODE_ENV !== 'test' ? await getCachedJson(cacheKey) : null;
    const compareResult = cachedCompare || (await compareProductsWithAi({ products, focus, priority }));
    const { analysis, structured, usedAi } = compareResult;

    if (!cachedCompare && usedAi && process.env.NODE_ENV !== 'test') {
      setCachedJson(cacheKey, { analysis, structured, usedAi }, 900).catch(() => null);
    }

    recordTelemetry({
      feature: 'compare',
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      productIds: validIds.map(String),
    });

    return res.json({
      products,
      analysis,
      structured,
      priority,
      usedAi,
    });
  } catch (err) {
    console.error('AI compare error:', err);
    return res.status(500).json({ error: 'Unable to compare products right now.' });
  }
});

/**
 * @swagger
 * /api/ai/loadout:
 *   post:
 *     summary: Assemble an interactive Prompt-to-Loadout setup bundle respecting budget and Gear Locker
 *     tags: [AI]
 */
async function resolveAiProfile(req) {
  if (req.body?.aiProfile && typeof req.body.aiProfile === 'object') {
    return req.body.aiProfile;
  }
  if (req.user?.id && typeof User.findById === 'function') {
    const userDoc = await User.findById(req.user.id)
      .select('aiProfile')
      .lean()
      .catch(() => null);
    if (userDoc?.aiProfile) return userDoc.aiProfile;
  }
  return null;
}

async function assembleLoadoutResponse({ req, mission, budget, priority, respectLocker, onStep }) {
  const [ownedGear, aiProfile] = await Promise.all([respectLocker ? resolveOwnedGear(req) : Promise.resolve([]), resolveAiProfile(req)]);
  const stockQuery = Product.find({ stock: { $gt: 0 } }).sort({ rating: -1, numReviews: -1 });
  const allInStock = typeof stockQuery?.limit === 'function' ? await stockQuery.limit(80).lean() : await stockQuery.lean();

  const runner = typeof buildSetupLoadoutWithCritic === 'function' ? buildSetupLoadoutWithCritic : buildSetupLoadout;
  const { plan, blueprint, criticSummary, usedAi } = await runner({
    mission,
    budget,
    priority,
    candidates: allInStock,
    ownedGear,
    aiProfile,
    onStep,
  });

  const productMap = new Map(allInStock.map(p => [String(p._id), p]));
  const prelimTotal = plan.slots.reduce((sum, s) => sum + (productMap.get(String(s.productId))?.price || 0), 0);
  const remainingBudget = Math.max(0, budget - prelimTotal);

  const slots = plan.slots
    .map(slot => {
      const productDoc = productMap.get(String(slot.productId));
      if (!productDoc) return null;
      const formatted = formatCandidateProduct(productDoc);
      const { cheaperAlternative, upgradeAlternative } = buildLoadoutAlternatives(allInStock, productDoc, remainingBudget);
      return {
        slotRole: slot.slotRole,
        reason: slot.reason,
        product: formatted,
        cheaperAlternative,
        upgradeAlternative,
      };
    })
    .filter(Boolean);

  const totalCost = slots.reduce((sum, s) => sum + (s.product.price || 0), 0);

  return {
    payload: {
      mission,
      budget,
      totalCost,
      remainingBudget: Math.max(0, budget - totalCost),
      summary: plan.summary,
      criticSummary: criticSummary || 'Verified compatibility & budget balance.',
      compatibilityNotes: plan.compatibilityNotes || [],
      blueprint: blueprint || { nodes: [], edges: [] },
      slots,
      ownedGearUsed: ownedGear,
      usedAi,
    },
    slots,
    usedAi,
  };
}

router.post('/loadout', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const mission = typeof req.body?.mission === 'string' ? req.body.mission.trim() : '';
    const budget = Math.min(25000, Math.max(100, Number(req.body?.budget) || 1500));
    const priority = String(req.body?.priority || 'balanced');
    const respectLocker = req.body?.respectLocker !== false;

    if (!mission || mission.length > 300) {
      return res.status(400).json({ error: 'Describe your setup mission in under 300 characters.' });
    }

    const { payload, slots, usedAi } = await assembleLoadoutResponse({
      req,
      mission,
      budget,
      priority,
      respectLocker,
    });

    recordTelemetry({
      feature: 'loadout',
      query: mission,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      productIds: slots.map(s => s.product.id),
      userId: req.user?.id,
    });

    return res.json(payload);
  } catch (err) {
    console.error('AI loadout error:', err);
    return res.status(500).json({ error: 'Unable to build setup loadout right now.' });
  }
});

router.post('/loadout/stream', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  const mission = typeof req.body?.mission === 'string' ? req.body.mission.trim() : '';
  const budget = Math.min(25000, Math.max(100, Number(req.body?.budget) || 1500));
  const priority = String(req.body?.priority || 'balanced');
  const respectLocker = req.body?.respectLocker !== false;

  if (!mission || mission.length > 300) {
    return res.status(400).json({ error: 'Describe your setup mission in under 300 characters.' });
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const sendEvent = data => res.write(`data: ${JSON.stringify(data)}\n\n`);

  try {
    const { payload, slots, usedAi } = await assembleLoadoutResponse({
      req,
      mission,
      budget,
      priority,
      respectLocker,
      onStep: stepInfo => sendEvent({ type: 'step', ...stepInfo }),
    });

    recordTelemetry({
      feature: 'loadout',
      query: mission,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      productIds: slots.map(s => s.product.id),
      userId: req.user?.id,
    });

    sendEvent({ type: 'done', ...payload });
    return res.end();
  } catch (err) {
    console.error('AI loadout stream error:', err);
    sendEvent({ type: 'error', error: 'Unable to stream setup loadout right now.' });
    return res.end();
  }
});

router.post('/compare/debate', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { productIds, focus = '' } = req.body || {};
    if (!Array.isArray(productIds) || productIds.length < 2 || productIds.length > 4) {
      return res.status(400).json({ error: 'Provide between 2 and 4 productIds for expert debate.' });
    }

    const validIds = productIds.filter(id => mongoose.Types.ObjectId.isValid(String(id)));
    if (validIds.length !== productIds.length) {
      return res.status(400).json({ error: 'All productIds must be valid IDs.' });
    }

    const docs = await Product.find({ _id: { $in: validIds } }).lean();
    if (docs.length < 2) {
      return res.status(404).json({ error: 'Could not find at least two matching products.' });
    }

    const products = docs.map(formatCandidateProduct);
    const aiProfile = await resolveAiProfile(req);
    const { debate, usedAi } = await runCompareDebate({ products, focus, aiProfile });

    recordTelemetry({
      feature: 'compare_debate',
      query: focus,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      productIds: validIds.map(String),
      userId: req.user?.id,
    });

    return res.json({ products, debate, usedAi });
  } catch (err) {
    console.error('Compare debate error:', err);
    return res.status(500).json({ error: 'Unable to run expert comparison debate right now.' });
  }
});

router.post('/workspace-audit', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { imageDataUrl, prompt = '' } = req.body || {};
    if (!imageDataUrl) {
      return res.status(400).json({ error: 'imageDataUrl is required.' });
    }

    const allInStock = await Product.find({ stock: { $gt: 0 } })
      .sort({ rating: -1, numReviews: -1 })
      .limit(32)
      .lean();
    const { audit, usedAi } = await analyzeWorkspacePhoto({
      imageDataUrl,
      prompt,
      candidates: allInStock,
    });

    const productMap = new Map(allInStock.map(p => [String(p._id), formatCandidateProduct(p)]));
    const hydratedTiers = (audit.tiers || []).map(tier => {
      const items = (tier.itemIds || []).map(id => productMap.get(String(id))).filter(Boolean);
      const totalPrice = items.reduce((sum, p) => sum + Number(p.price || 0), 0);
      return {
        tierName: tier.tierName,
        tagline: tier.tagline,
        reasoning: tier.reasoning,
        items,
        totalPrice: Math.round(totalPrice * 100) / 100,
      };
    });

    recordTelemetry({
      feature: 'workspace_audit',
      query: prompt,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      userId: req.user?.id,
    });

    return res.json({
      detectedSetup: audit.detectedSetup,
      scores: audit.scores,
      bottlenecks: audit.bottlenecks,
      tiers: hydratedTiers,
      usedAi,
    });
  } catch (err) {
    if (err?.message?.includes('Image must be') || err?.message?.includes('signature') || err?.message?.includes('4MB')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('Workspace audit error:', err);
    return res.status(500).json({ error: 'Unable to audit uploaded workspace photo right now.' });
  }
});

router.post('/voice-transcribe', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { audioDataUrl, prompt = '' } = req.body || {};
    if (!audioDataUrl) {
      return res.status(400).json({ error: 'audioDataUrl is required.' });
    }

    const { text, usedAi } = await transcribeVoiceAudio({ audioDataUrl, prompt });

    recordTelemetry({
      feature: 'voice_transcribe',
      query: text.slice(0, 100),
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      userId: req.user?.id,
    });

    return res.json({ text, usedAi });
  } catch (err) {
    if (err?.message?.includes('Audio must be') || err?.message?.includes('signature') || err?.message?.includes('empty') || err?.message?.includes('limit')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('Voice transcription error:', err);
    return res.status(500).json({ error: 'Unable to transcribe voice recording right now.' });
  }
});

router.post('/loadout/swap', aiLimiter, async (req, res) => {
  try {
    const { slotRole, currentProductId, direction = 'cheaper', budget = 1500, otherSlotsTotal = 0 } = req.body || {};
    if (!slotRole || !currentProductId) {
      return res.status(400).json({ error: 'slotRole and currentProductId are required.' });
    }

    const currentDoc = await Product.findById(currentProductId).lean();
    if (!currentDoc) return res.status(404).json({ error: 'Current slot product not found.' });

    const swapQuery = Product.find({ stock: { $gt: 0 } });
    const allInStock = typeof swapQuery?.limit === 'function' ? await swapQuery.limit(120).lean() : await swapQuery.lean();
    const maxAllowedPrice = Math.max(0, Number(budget) - Number(otherSlotsTotal || 0));
    const roleMatches = allInStock.filter(p => String(p._id) !== String(currentProductId) && inferDeviceRole(p) === slotRole);

    let nextDoc = null;
    if (direction === 'upgrade') {
      nextDoc = roleMatches.filter(p => p.price > currentDoc.price && p.price <= maxAllowedPrice).sort((a, b) => a.price - b.price)[0];
    } else {
      nextDoc = roleMatches.filter(p => p.price < currentDoc.price).sort((a, b) => b.price - a.price)[0];
    }

    if (!nextDoc) {
      return res.status(404).json({ error: `No ${direction} in-stock alternative found within budget for ${slotRole}.` });
    }

    const remainingAfterSwap = Math.max(0, Number(budget) - Number(otherSlotsTotal || 0) - nextDoc.price);
    const alts = buildLoadoutAlternatives(allInStock, nextDoc, remainingAfterSwap);

    return res.json({
      slotRole,
      product: formatCandidateProduct(nextDoc),
      ...alts,
    });
  } catch (err) {
    console.error('Loadout swap error:', err);
    return res.status(500).json({ error: 'Unable to swap slot item.' });
  }
});

/**
 * @swagger
 * /api/ai/compatibility:
 *   post:
 *     summary: Check hardware & ecosystem compatibility across cart, product, and Gear Locker
 *     tags: [AI]
 */
router.post('/compatibility', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { productIds = [] } = req.body || {};
    const validIds = Array.isArray(productIds) ? productIds.filter(id => mongoose.Types.ObjectId.isValid(String(id))).slice(0, 12) : [];

    const items = validIds.length ? await Product.find({ _id: { $in: validIds } }).lean() : [];
    const ownedGear = await resolveOwnedGear(req);

    if (!items.length && !ownedGear.length) {
      return res.status(400).json({ error: 'Provide at least one product or saved Gear Locker item to check compatibility.' });
    }

    const deterministicReport = checkDeterministicCompatibility(items, ownedGear);
    const { advice, usedAi } = await explainSetupCompatibility({
      items,
      ownedGear,
      deterministicReport,
    });

    recordTelemetry({
      feature: 'compatibility',
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      productIds: validIds.map(String),
      userId: req.user?.id,
    });

    return res.json({
      ...deterministicReport,
      advice,
      usedAi,
    });
  } catch (err) {
    console.error('Compatibility check error:', err);
    return res.status(500).json({ error: 'Unable to run compatibility check right now.' });
  }
});

/**
 * @swagger
 * /api/ai/visual-search:
 *   post:
 *     summary: Visual Gear Search using Groq Llama 4 Vision
 *     tags: [AI]
 */
router.post('/visual-search', aiLimiter, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { imageDataUrl, prompt = '' } = req.body || {};
    if (!imageDataUrl) {
      return res.status(400).json({ error: 'imageDataUrl is required.' });
    }

    const { intent, usedAi } = await analyzeGearImage({ imageDataUrl, prompt });
    const searchQuery = [intent.brand, intent.detectedDevice, ...(intent.keywords || [])].filter(Boolean).join(' ');
    const matchedDocs = await retrieveCandidateProducts(searchQuery, 6);

    recordTelemetry({
      feature: 'visual_search',
      query: searchQuery,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      zeroResults: matchedDocs.length === 0,
    });

    return res.json({
      intent,
      products: matchedDocs.map(formatCandidateProduct),
      usedAi,
    });
  } catch (err) {
    if (err?.message?.includes('Image must be') || err?.message?.includes('signature') || err?.message?.includes('4MB')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('Visual search error:', err);
    return res.status(500).json({ error: 'Unable to analyze uploaded gear image right now.' });
  }
});

/**
 * @swagger
 * /api/ai/support-device:
 *   post:
 *     summary: Post-purchase device setup & troubleshooting support scoped to verified order
 *     tags: [AI]
 */
router.post('/support-device', aiLimiter, optionalAuth, async (req, res) => {
  const startedAt = Date.now();
  try {
    const { orderNumber, email, productId, question = '' } = req.body || {};
    if (!orderNumber || !productId) {
      return res.status(400).json({ error: 'orderNumber and productId are required.' });
    }

    const orderFilter = { orderNumber: String(orderNumber).trim().toUpperCase() };
    if (req.user?.id) {
      orderFilter.$or = [{ userId: req.user.id }, { email: String(req.user.email || '').toLowerCase() }];
    } else if (email) {
      orderFilter.email = String(email).trim().toLowerCase();
    } else {
      return res.status(401).json({ error: 'Authentication or order email is required.' });
    }

    const order = await Order.findOne(orderFilter).lean();
    if (!order) {
      return res.status(404).json({ error: 'Order not found for your account.' });
    }

    const product = mongoose.Types.ObjectId.isValid(String(productId)) ? await Product.findById(productId).lean() : null;

    const orderItem = (order.items || []).find(i => String(i.productId) === String(productId));
    if (!product && !orderItem) {
      return res.status(404).json({ error: 'Product not found in this order.' });
    }

    const targetProduct = product || { name: orderItem.name, price: orderItem.price, category: 'electronics' };
    const orderDate = order.createdAt ? new Date(order.createdAt).getTime() : Date.now();
    const daysSinceOrder = Math.max(0, Math.floor((Date.now() - orderDate) / (24 * 60 * 60 * 1000)));
    const returnEligible = daysSinceOrder <= 30;

    const { support, usedAi } = await generateDeviceSupport({
      product: targetProduct,
      question,
      returnEligible,
    });

    recordTelemetry({
      feature: 'support_device',
      query: question,
      latencyMs: Date.now() - startedAt,
      usedAi: Boolean(usedAi),
      fallback: !usedAi,
      productIds: [String(productId)],
      userId: req.user?.id,
    });

    return res.json({
      orderNumber: order.orderNumber,
      productName: targetProduct.name,
      daysSinceOrder,
      returnEligible,
      support,
      usedAi,
    });
  } catch (err) {
    console.error('Device support error:', err);
    return res.status(500).json({ error: 'Unable to load device support guidance.' });
  }
});

router.post('/telemetry', optionalAuth, async (req, res) => {
  try {
    const { conversionType = '', productIds = [], query = '' } = req.body || {};
    if (!conversionType) {
      return res.status(400).json({ error: 'conversionType is required.' });
    }
    await recordTelemetry({
      feature: 'conversion',
      conversionType,
      productIds,
      query,
      userId: req.user?.id,
    });
    return res.status(201).json({ recorded: true });
  } catch (_err) {
    return res.status(500).json({ error: 'Unable to record telemetry.' });
  }
});

module.exports = router;
