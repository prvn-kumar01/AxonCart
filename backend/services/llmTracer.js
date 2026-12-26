const crypto = require('crypto');
const axios = require('axios');
const logger = require('../utils/logger');

const MAX_SAMPLES_PER_ROUTE = 200;
const routeHistograms = new Map();
const llmCounters = {
  totalCalls: 0,
  smallModelCalls: 0,
  smartModelCalls: 0,
  cacheHits: 0,
  llmCallsSaved: 0,
  estimatedTokens: 0,
};

function normalizeRouteBucket(pathStr = '') {
  const clean = String(pathStr || '').split('?')[0];
  if (clean.startsWith('/api/products')) return '/api/products';
  if (clean.startsWith('/api/search')) return '/api/search';
  if (clean.startsWith('/api/ai')) return '/api/ai';
  if (clean.startsWith('/api/checkout')) return '/api/checkout';
  if (clean.startsWith('/api/orders')) return '/api/orders';
  if (clean.startsWith('/api/auth')) return '/api/auth';
  if (clean.startsWith('/api/admin')) return '/api/admin';
  if (clean.startsWith('/api/webhooks')) return '/api/webhooks';
  return clean || '/';
}

function recordRouteMetric(pathStr, statusCode, durationMs) {
  const bucket = normalizeRouteBucket(pathStr);
  let stats = routeHistograms.get(bucket);
  if (!stats) {
    stats = { count: 0, errors: 0, samples: [] };
    routeHistograms.set(bucket, stats);
  }
  stats.count += 1;
  if (statusCode >= 500) {
    stats.errors += 1;
  }
  stats.samples.push(Math.max(0, Math.round(durationMs)));
  if (stats.samples.length > MAX_SAMPLES_PER_ROUTE) {
    stats.samples.shift();
  }
}

function percentile(sortedArr, pct) {
  if (!sortedArr.length) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.ceil((pct / 100) * sortedArr.length) - 1));
  return sortedArr[idx];
}

function getRouteMetricsSummary() {
  const routes = {};
  let totalRequests = 0;
  let totalErrors = 0;
  const allSamples = [];

  for (const [bucket, stats] of routeHistograms.entries()) {
    const sorted = [...stats.samples].sort((a, b) => a - b);
    totalRequests += stats.count;
    totalErrors += stats.errors;
    allSamples.push(...sorted);
    routes[bucket] = {
      count: stats.count,
      errors: stats.errors,
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
    };
  }

  allSamples.sort((a, b) => a - b);
  return {
    totalRequests,
    errorRatePct: totalRequests > 0 ? Math.round((totalErrors / totalRequests) * 1000) / 10 : 0,
    p50Ms: percentile(allSamples, 50),
    p95Ms: percentile(allSamples, 95),
    routes,
    llmStats: {
      ...llmCounters,
      cacheHitRatePct:
        llmCounters.totalCalls + llmCounters.cacheHits > 0
          ? Math.round((llmCounters.cacheHits / (llmCounters.totalCalls + llmCounters.cacheHits)) * 1000) / 10
          : 0,
      smallModelPct:
        llmCounters.smallModelCalls + llmCounters.smartModelCalls > 0
          ? Math.round((llmCounters.smallModelCalls / (llmCounters.smallModelCalls + llmCounters.smartModelCalls)) * 1000) / 10
          : 0,
    },
  };
}

function requestContextMiddleware(req, res, next) {
  const incomingId = req.headers?.['x-request-id'];
  const requestId = incomingId && typeof incomingId === 'string' ? incomingId.slice(0, 80) : crypto.randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    recordRouteMetric(req.originalUrl || req.path || '/', res.statusCode || 200, durationMs);
    if (process.env.NODE_ENV !== 'test' && req.originalUrl?.startsWith('/api')) {
      logger.info(
        { requestId, method: req.method, path: req.originalUrl?.split('?')[0], statusCode: res.statusCode, durationMs },
        'HTTP request completed'
      );
    }
  });

  next();
}

function isLangfuseConfigured() {
  return Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY && process.env.NODE_ENV !== 'test');
}

function shouldSampleLangfuse() {
  const raw = Number(process.env.LANGFUSE_SAMPLE_RATE);
  const rate = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.25;
  return Math.random() <= rate;
}

async function exportLangfuseTrace({
  feature = 'ai',
  model = 'deterministic',
  promptVersion = 'v1',
  provider = 'local',
  latencyMs = 0,
  cacheHit = false,
  fallback = false,
  estimatedTokens = 0,
  requestId = null,
}) {
  llmCounters.totalCalls += 1;
  if (cacheHit) {
    llmCounters.cacheHits += 1;
    llmCounters.llmCallsSaved += 1;
  }
  if (/8b|20b|whisper|deterministic|mock/i.test(String(model))) {
    llmCounters.smallModelCalls += 1;
  } else if (/70b|120b|27b|qwen|scout|gemini/i.test(String(model))) {
    llmCounters.smartModelCalls += 1;
  }
  llmCounters.estimatedTokens += Math.max(0, Number(estimatedTokens) || 0);

  if (!isLangfuseConfigured() || !shouldSampleLangfuse()) {
    return false;
  }

  const host = String(process.env.LANGFUSE_HOST || 'https://cloud.langfuse.com').replace(/\/$/, '');
  const traceId = requestId || crypto.randomUUID();
  const obsId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const startIso = new Date(Date.now() - Math.max(1, Number(latencyMs) || 1)).toISOString();
  const authHeader = `Basic ${Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString('base64')}`;

  try {
    await axios.post(
      `${host}/api/public/ingestion`,
      {
        batch: [
          {
            id: crypto.randomUUID(),
            type: 'trace-create',
            timestamp: nowIso,
            body: {
              id: traceId,
              name: `axoncart:${feature}`,
              metadata: { promptVersion, provider, cacheHit, fallback },
            },
          },
          {
            id: crypto.randomUUID(),
            type: 'generation-create',
            timestamp: nowIso,
            body: {
              id: obsId,
              traceId,
              name: `${feature}:${promptVersion}`,
              model: String(model),
              startTime: startIso,
              endTime: nowIso,
              usage: { totalTokens: Math.max(0, Number(estimatedTokens) || 0) },
              metadata: { provider, cacheHit, fallback, latencyMs },
            },
          },
        ],
      },
      {
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        timeout: 3000,
      }
    );
    return true;
  } catch (_err) {
    return false;
  }
}

module.exports = {
  requestContextMiddleware,
  recordRouteMetric,
  getRouteMetricsSummary,
  exportLangfuseTrace,
  llmCounters,
};
