const mongoose = require('mongoose');
const AiTelemetry = require('../models/aiTelemetry');
const { exportLangfuseTrace } = require('./llmTracer');

function recordTelemetry({
  feature,
  query = '',
  latencyMs = 0,
  usedAi = false,
  fallback = false,
  zeroResults = false,
  conversionType = '',
  productIds = [],
  userId = null,
  model = '',
  promptVersion = 'v1',
  cacheHit = false,
  estimatedTokens = 0,
  requestId = '',
} = {}) {
  try {
    if (!feature) return Promise.resolve(null);

    if (feature !== 'search' && feature !== 'conversion') {
      exportLangfuseTrace({
        feature,
        model: model || (usedAi ? 'groq-llm' : 'deterministic'),
        promptVersion,
        provider: usedAi ? 'groq' : 'deterministic',
        latencyMs,
        cacheHit,
        fallback,
        estimatedTokens,
        requestId,
      }).catch(() => null);
    }

    // Avoid Mongoose command buffering in unit tests where DB isn't connected unless mocked explicitly
    const isMocked = Boolean(AiTelemetry.create && AiTelemetry.create.mock);
    if (!isMocked && mongoose.connection?.readyState !== 1) {
      return Promise.resolve(null);
    }

    return AiTelemetry.create({
      feature,
      query: String(query || '').trim().slice(0, 200),
      latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
      usedAi: Boolean(usedAi),
      fallback: Boolean(fallback),
      zeroResults: Boolean(zeroResults),
      conversionType: String(conversionType || '').trim().slice(0, 60),
      aiModel: String(model || '').trim().slice(0, 80),
      promptVersion: String(promptVersion || '').trim().slice(0, 30),
      cacheHit: Boolean(cacheHit),
      estimatedTokens: Math.max(0, Math.round(Number(estimatedTokens) || 0)),
      requestId: String(requestId || '').trim().slice(0, 80),
      productIds: Array.isArray(productIds) ? productIds.map(String).slice(0, 12) : [],
      userId: userId && mongoose.Types.ObjectId.isValid(String(userId)) ? userId : null,
    }).catch(() => null);
  } catch (_err) {
    return Promise.resolve(null);
  }
}

module.exports = {
  recordTelemetry,
};
