const jwt = require('jsonwebtoken');

const AUTH_COOKIE_NAME = 'nexus_auth_token';

function parseCookieHeader(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return {};
  return cookieHeader.split(';').reduce((acc, part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = decodeURIComponent(part.slice(idx + 1).trim());
      acc[key] = val;
    }
    return acc;
  }, {});
}

function getAuthCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60 * 1000,
  };
}

function extractToken(req) {
  if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
    return String(req.cookies[AUTH_COOKIE_NAME]).trim();
  }

  const parsedCookies = parseCookieHeader(req.headers?.cookie);
  if (parsedCookies[AUTH_COOKIE_NAME]) {
    return parsedCookies[AUTH_COOKIE_NAME];
  }

  const authHeader = req.header('authorization') || req.header('Authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const legacyToken = req.header('x-auth-token');
  return legacyToken ? legacyToken.trim() : null;
}

function verifyToken(token) {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    const err = new Error('JWT_SECRET is not configured');
    err.statusCode = 500;
    throw err;
  }
  return jwt.verify(token, secret);
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ msg: 'No token, authorization denied' });
  }

  try {
    const decoded = verifyToken(token);
    req.user = decoded.user;
    return next();
  } catch (err) {
    if (err.statusCode === 500) {
      return res.status(500).json({ msg: 'Server authentication configuration error' });
    }
    return res.status(401).json({ msg: 'Token is not valid' });
  }
}

function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next();

  try {
    const decoded = verifyToken(token);
    req.user = decoded.user;
  } catch (_err) {
    // Guest access allowed when token is absent or invalid
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ msg: 'Admin access required' });
  }
  return next();
}

module.exports = requireAuth;
module.exports.requireAuth = requireAuth;
module.exports.optionalAuth = optionalAuth;
module.exports.requireAdmin = requireAdmin;
module.exports.extractToken = extractToken;
module.exports.AUTH_COOKIE_NAME = AUTH_COOKIE_NAME;
module.exports.getAuthCookieOptions = getAuthCookieOptions;
