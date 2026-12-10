const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { check, validationResult } = require('express-validator');
const User = require('../models/user');
const { requireAuth, AUTH_COOKIE_NAME, getAuthCookieOptions } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');
const { inferDeviceRole, inferEcosystem } = require('../utils/catalogSpecs');
const { sendPasswordResetEmail } = require('../services/emailService');
const { enqueueOrRun } = require('../services/queueService');

const router = express.Router();

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
});

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

function getJwtSecret() {
  return process.env.JWT_SECRET;
}

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken).trim()).digest('hex');
}

function generateResetCode() {
  return String(crypto.randomInt(100000, 999999));
}

function signAuthToken(user) {
  const secret = getJwtSecret();
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  const payload = {
    user: {
      id: user.id || String(user._id),
      role: user.role || 'customer',
      email: user.email,
    },
  };
  return new Promise((resolve, reject) => {
    jwt.sign(payload, secret, { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }, (err, token) => {
      if (err) return reject(err);
      return resolve(token);
    });
  });
}

/**
 * @swagger
 * /api/auth/register:
 *   post:
 *     summary: Register a new user
 *     tags: [Auth]
 */
router.post(
  '/register',
  authLimiter,
  [
    check('name', 'Name is required').trim().not().isEmpty(),
    check('email', 'Please include a valid email').trim().isEmail(),
    check('password', 'Please enter a password with 6 or more characters').isLength({ min: 6 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const name = String(req.body.name).trim();
    const email = String(req.body.email).trim().toLowerCase();
    const { password } = req.body;

    try {
      let user = await User.findOne({ email });
      if (user) {
        return res.status(400).json({ msg: 'User already exists' });
      }

      user = new User({
        name,
        email,
        password,
        role: 'customer',
      });

      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(password, salt);

      await user.save();

      const token = await signAuthToken(user);
      res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
      return res.json({
        token,
        user: {
          id: user.id || String(user._id || ''),
          name: user.name || name,
          email: user.email || email,
          role: user.role || 'customer',
        },
      });
    } catch (err) {
      console.error(err.message);
      return res.status(500).send('Server error');
    }
  }
);

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Authenticate a user and return a JWT token
 *     tags: [Auth]
 */
router.post(
  '/login',
  authLimiter,
  [check('email', 'Please include a valid email').trim().isEmail(), check('password', 'Password is required').exists({ checkFalsy: true })],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const email = String(req.body.email).trim().toLowerCase();
    const { password } = req.body;

    try {
      const user = await User.findOne({ email });
      if (!user) {
        return res.status(400).json({ msg: 'Invalid credentials' });
      }

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(400).json({ msg: 'Invalid credentials' });
      }

      const token = await signAuthToken(user);
      res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
      return res.json({
        token,
        user: {
          id: user.id || String(user._id || ''),
          name: user.name || '',
          email: user.email || email,
          role: user.role || 'customer',
        },
      });
    } catch (err) {
      console.error(err.message);
      return res.status(500).send('Server error');
    }
  }
);

router.post('/logout', (_req, res) => {
  const { maxAge, ...clearOptions } = getAuthCookieOptions();
  res.clearCookie(AUTH_COOKIE_NAME, clearOptions);
  return res.json({ msg: 'Logged out successfully' });
});

/**
 * @swagger
 * /api/auth/me:
 *   get:
 *     summary: Get currently authenticated user profile
 *     tags: [Auth]
 */
router.get('/me', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password -resetPasswordTokenHash -resetPasswordExpiresAt');
    if (!user) {
      return res.status(404).json({ msg: 'User not found' });
    }
    return res.json(user);
  } catch (err) {
    console.error(err.message);
    return res.status(500).send('Server error');
  }
});

async function handleForgotPasswordRequest(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }

  const email = String(req.body.email).trim().toLowerCase();
  const genericResponse = {
    msg: 'If an account matches that email, a verification code has been issued.',
  };

  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.json(genericResponse);
    }

    const resetCode = generateResetCode();
    user.resetPasswordTokenHash = hashResetToken(resetCode);
    user.resetPasswordExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await user.save();

    await enqueueOrRun('emails', 'password-reset', { to: email, code: resetCode }, data => sendPasswordResetEmail(data));

    if (process.env.NODE_ENV !== 'production') {
      return res.json({
        ...genericResponse,
        devResetToken: resetCode,
      });
    }

    return res.json(genericResponse);
  } catch (err) {
    console.error(err.message);
    return res.status(500).send('Server error');
  }
}

/**
 * @swagger
 * /api/auth/forgot-password:
 *   post:
 *     summary: Request a time-limited password reset code
 *     tags: [Auth]
 */
router.post('/forgot-password', authLimiter, [check('email', 'Please include a valid email').trim().isEmail()], handleForgotPasswordRequest);

// Legacy alias hardened to issue a time-limited reset token without leaking account existence
router.post('/verify-email', authLimiter, [check('email', 'Please include a valid email').trim().isEmail()], handleForgotPasswordRequest);

/**
 * @swagger
 * /api/auth/reset-password:
 *   post:
 *     summary: Reset password using email, verification token, and new password
 *     tags: [Auth]
 */
router.post(
  '/reset-password',
  authLimiter,
  [
    check('email', 'Please include a valid email').trim().isEmail(),
    check('token', 'Reset verification code is required').trim().not().isEmpty(),
    check('password', 'Please enter a password with 6 or more characters').isLength({ min: 6 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const email = String(req.body.email).trim().toLowerCase();
    const token = String(req.body.token).trim();
    const { password } = req.body;

    try {
      const user = await User.findOne({ email });
      if (!user || !user.resetPasswordTokenHash || !user.resetPasswordExpiresAt) {
        return res.status(400).json({ msg: 'Invalid or expired reset code' });
      }

      if (new Date(user.resetPasswordExpiresAt).getTime() <= Date.now()) {
        return res.status(400).json({ msg: 'Reset code has expired. Please request a new one.' });
      }

      const providedHash = hashResetToken(token);
      const expectedBuf = Buffer.from(user.resetPasswordTokenHash, 'hex');
      const providedBuf = Buffer.from(providedHash, 'hex');

      if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
        return res.status(400).json({ msg: 'Invalid or expired reset code' });
      }

      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(password, salt);
      user.resetPasswordTokenHash = null;
      user.resetPasswordExpiresAt = null;
      await user.save();

      return res.json({ msg: 'Password successfully reset' });
    } catch (err) {
      console.error(err.message);
      return res.status(500).send('Server error');
    }
  }
);

router.get('/gear-locker', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('gearLocker').lean();
    if (!user) return res.status(404).json({ msg: 'User not found' });
    return res.json({ gearLocker: user.gearLocker || [] });
  } catch (err) {
    console.error('Error loading gear locker:', err.message);
    return res.status(500).json({ error: 'Unable to load Gear Locker' });
  }
});

router.post('/gear-locker', requireAuth, async (req, res) => {
  try {
    const label = String(req.body?.label || '')
      .trim()
      .slice(0, 120);
    if (!label) {
      return res.status(400).json({ error: 'Device name/label is required.' });
    }

    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: 'User not found' });

    if (user.gearLocker.length >= 20) {
      return res.status(400).json({ error: 'Gear Locker supports up to 20 saved devices.' });
    }

    const brand = String(req.body?.brand || '')
      .trim()
      .slice(0, 60);
    const deviceRole = req.body?.deviceRole || inferDeviceRole({ name: label, brand });
    const ecosystem = req.body?.ecosystem || inferEcosystem({ name: label, brand });

    user.gearLocker.push({
      label,
      brand,
      deviceRole,
      ecosystem,
      productId: req.body?.productId || null,
    });

    await user.save();
    return res.status(201).json({ gearLocker: user.gearLocker });
  } catch (err) {
    console.error('Error adding gear locker item:', err.message);
    return res.status(500).json({ error: 'Unable to save device to Gear Locker.' });
  }
});

router.delete('/gear-locker/:itemId', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: 'User not found' });

    user.gearLocker = (user.gearLocker || []).filter(item => String(item._id) !== String(req.params.itemId));
    await user.save();
    return res.json({ gearLocker: user.gearLocker });
  } catch (err) {
    console.error('Error removing gear locker item:', err.message);
    return res.status(500).json({ error: 'Unable to remove device from Gear Locker.' });
  }
});

router.get('/ai-profile', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('aiProfile').lean();
    if (!user) return res.status(404).json({ msg: 'User not found' });
    return res.json({
      aiProfile: user.aiProfile || {
        preferredEcosystems: [],
        avoidTags: [],
        primaryUseCase: '',
        budgetStyle: 'balanced',
      },
    });
  } catch (err) {
    console.error('Error loading AI profile:', err.message);
    return res.status(500).json({ error: 'Unable to load AI buyer preferences.' });
  }
});

router.put('/ai-profile', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ msg: 'User not found' });

    const preferredEcosystems = Array.isArray(req.body?.preferredEcosystems)
      ? req.body.preferredEcosystems
          .map(v => String(v).trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 6)
      : user.aiProfile?.preferredEcosystems || [];
    const avoidTags = Array.isArray(req.body?.avoidTags)
      ? req.body.avoidTags
          .map(v => String(v).trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 8)
      : user.aiProfile?.avoidTags || [];
    const primaryUseCase = typeof req.body?.primaryUseCase === 'string' ? req.body.primaryUseCase.trim().slice(0, 80) : user.aiProfile?.primaryUseCase || '';
    const allowedStyles = ['value', 'balanced', 'premium'];
    const budgetStyle = allowedStyles.includes(req.body?.budgetStyle) ? req.body.budgetStyle : user.aiProfile?.budgetStyle || 'balanced';

    user.aiProfile = { preferredEcosystems, avoidTags, primaryUseCase, budgetStyle };
    await user.save();

    return res.json({ aiProfile: user.aiProfile });
  } catch (err) {
    console.error('Error updating AI profile:', err.message);
    return res.status(500).json({ error: 'Unable to update AI buyer preferences.' });
  }
});

module.exports = router;
