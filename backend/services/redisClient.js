const Redis = require('ioredis');
const logger = require('../utils/logger');

let redisClient = null;
let redisReady = false;

function getRedisUrl() {
  return process.env.REDIS_URL || '';
}

function getRedisClient() {
  if (process.env.NODE_ENV === 'test') return null;
  const url = getRedisUrl();
  if (!url) return null;

  if (!redisClient) {
    redisClient = new Redis(url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
    });

    redisClient.on('ready', () => {
      redisReady = true;
      logger.info('Redis connection ready');
    });

    redisClient.on('error', err => {
      redisReady = false;
      logger.warn({ err: err.message }, 'Redis error (falling back cleanly)');
    });

    redisClient.on('end', () => {
      redisReady = false;
    });

    redisClient.connect().catch(err => {
      redisReady = false;
      logger.warn({ err: err.message }, 'Initial Redis connection deferred');
    });
  }

  return redisClient;
}

function isRedisReady() {
  return Boolean(redisClient && redisReady && redisClient.status === 'ready');
}

async function getCachedJson(key) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return null;
  try {
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_err) {
    return null;
  }
}

async function setCachedJson(key, value, ttlSeconds = 300) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return false;
  try {
    await client.set(key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds)));
    return true;
  } catch (_err) {
    return false;
  }
}

async function incrementRateLimitCounter(key, windowMs) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) return null;
  try {
    const count = await client.incr(key);
    let ttlMs = await client.pttl(key);
    if (count === 1 || ttlMs <= 0) {
      await client.pexpire(key, windowMs);
      ttlMs = windowMs;
    }
    return { count, resetAt: Date.now() + ttlMs };
  } catch (_err) {
    return null;
  }
}

module.exports = {
  getRedisUrl,
  getRedisClient,
  isRedisReady,
  getCachedJson,
  setCachedJson,
  incrementRateLimitCounter,
};
