const crypto = require('crypto');
const { getCachedJson, setCachedJson, isRedisReady, incrementRateLimitCounter } = require('./redisClient');

const PROMPT_VERSIONS = Object.freeze({
  chat: 'chat-v2',
  agent: 'agent-v2',
  compare: 'compare-v2',
  compare_debate: 'debate-v1',
  loadout: 'loadout-v2',
  critic: 'critic-v1',
  workspace_audit: 'audit-v1',
  visual_search: 'vision-v1',
  voice_transcribe: 'whisper-v1',
  compatibility: 'compat-v1',
  insights: 'insights-v1',
  support_device: 'support-v1',
  seo: 'seo-v1',
  reviews: 'reviews-v1',
});

const CIRCUIT_WINDOW_MS = 60 * 1000;
const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_COOLDOWN_MS = 30 * 1000;
const SEMANTIC_CACHE_MAX_ENTRIES = 120;
const SEMANTIC_SIMILARITY_THRESHOLD = 0.95;

const circuits = {
  groq: { failures: [], openUntil: 0, state: 'closed' },
  gemini: { failures: [], openUntil: 0, state: 'closed' },
};

const dailyUsage = {
  dayKey: '',
  groq: 0,
  gemini: 0,
};

const semanticCacheList = [];

function currentUtcDayKey() {
  return new Date().toISOString().slice(0, 10);
}

function resetDailyIfNeeded() {
  const today = currentUtcDayKey();
  if (dailyUsage.dayKey !== today) {
    dailyUsage.dayKey = today;
    dailyUsage.groq = 0;
    dailyUsage.gemini = 0;
  }
}

function isMockAiMode() {
  return String(process.env.AI_PROVIDER || '').trim().toLowerCase() === 'mock';
}

async function maybeMockDelay() {
  if (!isMockAiMode() || process.env.NODE_ENV === 'test') return;
  const delayMs = Number(process.env.AI_MOCK_DELAY_MS || 0);
  if (Number.isFinite(delayMs) && delayMs > 0) {
    await new Promise(resolve => setTimeout(resolve, Math.min(2000, delayMs)));
  }
}

function getCallTimeoutMs() {
  const parsed = Number(process.env.AI_CALL_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed >= 500 ? parsed : 8000;
}

function withTimeout(promise, timeoutMs = getCallTimeoutMs(), label = 'AI call') {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`);
      err.code = 'AI_TIMEOUT';
      reject(err);
    }, timeoutMs);
    if (typeof timerId.unref === 'function') timerId.unref();
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) clearTimeout(timerId);
  });
}

function isCircuitOpen(provider) {
  const entry = circuits[provider];
  if (!entry) return false;
  const now = Date.now();
  if (entry.openUntil > now) {
    entry.state = 'open';
    return true;
  }
  if (entry.state === 'open') {
    entry.state = 'half-open';
  }
  return false;
}

function recordProviderSuccess(provider) {
  const entry = circuits[provider];
  if (!entry) return;
  entry.failures = [];
  entry.openUntil = 0;
  entry.state = 'closed';
}

function parseRetryAfterMs(err) {
  const header = err?.headers?.['retry-after'] || err?.response?.headers?.['retry-after'];
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(120 * 1000, seconds * 1000);
  }
  return CIRCUIT_COOLDOWN_MS;
}

function recordProviderFailure(provider, err) {
  const entry = circuits[provider];
  if (!entry) return;
  const now = Date.now();
  entry.failures = entry.failures.filter(ts => now - ts <= CIRCUIT_WINDOW_MS);
  entry.failures.push(now);

  const isRateLimit = err?.status === 429 || err?.response?.status === 429;
  if (isRateLimit || entry.failures.length >= CIRCUIT_FAILURE_THRESHOLD) {
    entry.openUntil = now + parseRetryAfterMs(err);
    entry.state = 'open';
  }
}

function getProviderQuotaCaps() {
  return {
    groq: Number(process.env.GROQ_DAILY_CAP) || 900,
    gemini: Number(process.env.GEMINI_DAILY_CAP) || 900,
  };
}

async function recordProviderCall(provider) {
  resetDailyIfNeeded();
  if (provider === 'groq' || provider === 'gemini') {
    dailyUsage[provider] += 1;
    if (isRedisReady() && process.env.NODE_ENV !== 'test') {
      await incrementRateLimitCounter(`quota:${provider}:${dailyUsage.dayKey}`, 24 * 60 * 60 * 1000).catch(() => null);
    }
  }
}

function getProviderQuotaDecision(provider = 'groq') {
  resetDailyIfNeeded();
  const caps = getProviderQuotaCaps();
  const cap = caps[provider] || 900;
  const used = dailyUsage[provider] || 0;
  return {
    used,
    cap,
    exhausted: used >= cap,
    preferFallback: used >= Math.floor(cap * 0.8),
  };
}

function normalizeQueryForCache(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s$]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trigramVector(text = '', dim = 64) {
  const vec = new Array(dim).fill(0);
  const padded = ` ${normalizeQueryForCache(text)} `;
  if (padded.length < 3) return vec;
  for (let i = 0; i <= padded.length - 3; i += 1) {
    const tri = padded.slice(i, i + 3);
    let hash = 0;
    for (let j = 0; j < tri.length; j += 1) {
      hash = (hash * 31 + tri.charCodeAt(j)) % dim;
    }
    vec[Math.abs(hash)] += 1;
  }
  const norm = Math.hypot(...vec);
  return norm ? vec.map(v => v / norm) : vec;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

async function getSemanticCachedResponse(feature, queryText) {
  const norm = normalizeQueryForCache(queryText);
  if (!norm) return null;

  const exactHash = crypto.createHash('sha1').update(`${feature}:${norm}`).digest('hex');
  if (process.env.NODE_ENV !== 'test') {
    const redisHit = await getCachedJson(`ai:sem:${exactHash}`);
    if (redisHit) {
      return { ...redisHit, cacheHit: true, matchType: 'redis-exact' };
    }
  }

  const exactLocal = semanticCacheList.find(item => item.feature === feature && item.exactHash === exactHash);
  if (exactLocal && exactLocal.expiresAt > Date.now()) {
    return { ...exactLocal.value, cacheHit: true, matchType: 'local-exact' };
  }

  const queryVec = trigramVector(norm);
  let best = null;
  let bestScore = 0;
  const now = Date.now();
  for (const item of semanticCacheList) {
    if (item.feature !== feature || item.expiresAt <= now) continue;
    const score = cosineSimilarity(queryVec, item.vector);
    if (score >= SEMANTIC_SIMILARITY_THRESHOLD && score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (best) {
    return { ...best.value, cacheHit: true, matchType: 'semantic', similarity: Math.round(bestScore * 1000) / 1000 };
  }
  return null;
}

async function setSemanticCachedResponse(feature, queryText, value, ttlSeconds = 600) {
  const norm = normalizeQueryForCache(queryText);
  if (!norm || !value) return false;
  const exactHash = crypto.createHash('sha1').update(`${feature}:${norm}`).digest('hex');

  if (process.env.NODE_ENV !== 'test') {
    setCachedJson(`ai:sem:${exactHash}`, value, ttlSeconds).catch(() => null);
  }

  const existingIdx = semanticCacheList.findIndex(item => item.exactHash === exactHash);
  const entry = {
    feature,
    exactHash,
    vector: trigramVector(norm),
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  };
  if (existingIdx !== -1) {
    semanticCacheList[existingIdx] = entry;
  } else {
    semanticCacheList.push(entry);
    if (semanticCacheList.length > SEMANTIC_CACHE_MAX_ENTRIES) {
      semanticCacheList.shift();
    }
  }
  return true;
}

function getAiResilienceStatus() {
  resetDailyIfNeeded();
  const caps = getProviderQuotaCaps();
  return {
    provider: isMockAiMode() ? 'mock' : process.env.GROQ_API_KEY ? 'groq' : 'deterministic',
    dailyUsage: { ...dailyUsage, caps },
    circuits: {
      groq: circuits.groq.state,
      gemini: circuits.gemini.state,
    },
    promptVersions: PROMPT_VERSIONS,
    semanticCacheEntries: semanticCacheList.length,
  };
}

function __resetResilienceStateForTests() {
  circuits.groq = { failures: [], openUntil: 0, state: 'closed' };
  circuits.gemini = { failures: [], openUntil: 0, state: 'closed' };
  dailyUsage.dayKey = '';
  dailyUsage.groq = 0;
  dailyUsage.gemini = 0;
  semanticCacheList.length = 0;
}

module.exports = {
  PROMPT_VERSIONS,
  isMockAiMode,
  maybeMockDelay,
  getCallTimeoutMs,
  withTimeout,
  isCircuitOpen,
  recordProviderSuccess,
  recordProviderFailure,
  recordProviderCall,
  getProviderQuotaDecision,
  normalizeQueryForCache,
  trigramVector,
  cosineSimilarity,
  getSemanticCachedResponse,
  setSemanticCachedResponse,
  getAiResilienceStatus,
  __resetResilienceStateForTests,
};
