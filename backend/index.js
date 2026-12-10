const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const logger = require('./utils/logger');
const { initSentry, captureException } = require('./utils/sentry');
const seedDB = require('./seed/productSeeds');
const syncPinecone = require('./sync/syncPinecone');
const Product = require('./models/product');
const productRoutes = require('./routes/products');
const checkoutRoutes = require('./routes/checkout');
const orderRoutes = require('./routes/orders');
const authRoutes = require('./routes/auth');
const searchRoutes = require('./routes/search');
const aiRoutes = require('./routes/ai');
const adminRoutes = require('./routes/admin');
const { router: webhookRoutes } = require('./routes/webhooks');
const { setupSwaggerUi, setupSwaggerJson } = require('./docs/swagger');
const { securityHeaders, createRateLimiter, csrfOriginCheck } = require('./middleware/security');
const { isRedisReady } = require('./services/redisClient');
const { startQueueWorkers, getQueueMode } = require('./services/queueService');
const { requestContextMiddleware, getRouteMetricsSummary } = require('./services/llmTracer');
const { sendPasswordResetEmail, sendOrderConfirmationEmail, sendOrderStatusUpdateEmail } = require('./services/emailService');
const { ensureProductSyncedWithPinecone, removeProductFromPinecone } = require('./services/pineconeSync');
const groqService = require('./services/groqService');

initSentry();

const app = express();
const PORT = Number(process.env.PORT) || 8000;

app.set('trust proxy', 1);
app.use(requestContextMiddleware);
app.use(securityHeaders);
app.use(cookieParser());

const baseOrigins = process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173';
const rawOrigins = process.env.RENDER_EXTERNAL_URL ? `${baseOrigins},${process.env.RENDER_EXTERNAL_URL}` : baseOrigins;
const allowedOrigins = rawOrigins
  .split(',')
  .map(origin => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use('/api/webhooks', webhookRoutes);
app.use('/api', csrfOriginCheck(allowedOrigins));
app.use('/api/ai/visual-search', express.json({ limit: '6mb' }));
app.use('/api/ai/workspace-audit', express.json({ limit: '6mb' }));
app.use('/api/ai/voice-transcribe', express.json({ limit: '6mb' }));

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

const globalApiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many API requests from this IP, please try again shortly.',
});
app.use('/api', globalApiLimiter);

const serveFrontendDist = String(process.env.SERVE_FRONTEND_DIST || '').toLowerCase() === 'true';
const frontendDistDir = path.resolve(__dirname, '..', 'dist');
const hasFrontendDist = serveFrontendDist && fs.existsSync(path.join(frontendDistDir, 'index.html'));

if (!hasFrontendDist) {
  app.get('/', (_req, res) => {
    res.redirect('/api-docs');
  });
}

app.get('/api/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    database: dbReady ? 'connected' : 'disconnected',
    redis: isRedisReady() ? 'connected' : 'fallback',
    queueMode: getQueueMode(),
    aiProvider: process.env.AI_PROVIDER || 'groq',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/metrics', (_req, res) => {
  res.json({
    uptimeSeconds: Math.round(process.uptime()),
    queueMode: getQueueMode(),
    ...getRouteMetricsSummary(),
    timestamp: new Date().toISOString(),
  });
});

setupSwaggerJson(app);
setupSwaggerUi(app);

app.use('/api/products', productRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

if (hasFrontendDist) {
  app.use(express.static(frontendDistDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendDistDir, 'index.html'));
  });
}

app.use((err, req, res, _next) => {
  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ error: err.message });
  }
  logger.error({ err: err?.message, path: req?.path }, 'Unhandled server error');
  captureException(err, { path: req?.path, method: req?.method });
  const status = err?.statusCode || 500;
  return res.status(status).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err?.message || 'Internal server error',
  });
});

async function bootstrap() {
  if (!process.env.MONGO_URI) {
    console.error('❌ MONGO_URI must be set');
    process.exit(1);
  }

  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB Connected');

    const skipSeed = process.env.SKIP_SEED_ON_START === 'true';
    if (!skipSeed) {
      try {
        const forceSeed = process.env.FORCE_SEED_ON_START === 'true';
        const result = await seedDB({ force: forceSeed, skipIfExists: !forceSeed });
        if (result?.seeded) {
          console.log('🪴 Database seeded');
        } else if (result?.skipped) {
          console.log('🌱 Seed skipped (existing products retained)');
        }
      } catch (err) {
        console.error('❌ Seeding error:', err);
      }
    }

    startQueueWorkers({
      emails: async (jobName, payload) => {
        if (jobName === 'password-reset') return sendPasswordResetEmail(payload);
        if (jobName === 'order-confirmation') return sendOrderConfirmationEmail(payload);
        if (jobName === 'order-status') return sendOrderStatusUpdateEmail(payload);
        return null;
      },
      'vector-sync': async (jobName, payload) => {
        if (jobName === 'delete-product') return removeProductFromPinecone(payload.productId);
        if (jobName === 'upsert-product') {
          const doc = await Product.findById(payload.productId).lean();
          if (doc) return ensureProductSyncedWithPinecone(doc);
        }
        return null;
      },
      'ai-enrichment': async (_jobName, payload) => {
        const product = await Product.findById(payload.productId);
        if (!product || !product.reviews?.length) return null;
        const summary = await groqService.summarizeReviews(product.reviews).catch(() => null);
        if (summary) product.aiReviewSummary = summary;
        if (typeof groqService.generateProductInsights === 'function') {
          const { insights } = await groqService.generateProductInsights({ product, reviews: product.reviews }).catch(() => ({}));
          if (insights) product.aiInsights = { ...insights, updatedAt: new Date() };
        }
        await product.save();
        return true;
      },
    });

    const server = app.listen(PORT, '0.0.0.0', () => {
      logger.info({ port: PORT, queueMode: getQueueMode(), serveFrontendDist: hasFrontendDist }, `Server ready on port ${PORT}.`);
    });

    const shutdown = signal => {
      logger.info({ signal }, 'Graceful shutdown initiated');
      server.close(async () => {
        await mongoose.connection.close().catch(() => null);
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 8000).unref();
    };
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));

    // Run vector index sync asynchronously after server starts accepting healthchecks
    if (process.env.PINECONE_API_KEY && process.env.PINECONE_HOST && process.env.GOOGLE_AI_API_KEY) {
      syncPinecone()
        .then(() => console.log('✅ Pinecone synced'))
        .catch(err => console.error('❌ Pinecone sync error (continuing with fallbacks):', err));
    }
  } catch (err) {
    console.error('❌ MongoDB connection error:', err);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  bootstrap();
}

module.exports = app;
