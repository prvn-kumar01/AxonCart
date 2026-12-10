const { isRedisReady, incrementRateLimitCounter } = require('../services/redisClient');

/**
 * Security HTTP headers and Redis-backed (with in-memory fallback) rate limiting middleware.
 */

function securityHeaders(_req, res, next) {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-XSS-Protection', '0');

  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
}

function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 100,
  message = 'Too many requests, please try again later.',
  keyGenerator = req => req.ip || req.headers['x-forwarded-for'] || 'unknown',
} = {}) {
  const hits = new Map();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }, Math.min(windowMs, 60 * 1000));

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return async function rateLimitMiddleware(req, res, next) {
    if (process.env.NODE_ENV === 'test') {
      return next();
    }

    const now = Date.now();
    const key = `rl:${String(keyGenerator(req))}`;

    let entry = isRedisReady() ? await incrementRateLimitCounter(key, windowMs) : null;

    if (!entry) {
      entry = hits.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        hits.set(key, entry);
      }
      entry.count += 1;
    }

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: message, msg: message });
    }

    return next();
  };
}

function csrfOriginCheck(allowedOrigins = []) {
  return function originGuardMiddleware(req, res, next) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return next();
    }
    const origin = req.headers?.origin;
    if (!origin) {
      return next();
    }
    if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      return next();
    }
    return res.status(403).json({ error: 'Cross-origin state-changing request rejected by CSRF guard.' });
  };
}

module.exports = {
  securityHeaders,
  createRateLimiter,
  csrfOriginCheck,
};
