const mongoose = require('mongoose');

const AiTelemetrySchema = new mongoose.Schema(
  {
    feature: {
      type: String,
      required: true,
      enum: [
        'search',
        'compare',
        'compare_debate',
        'loadout',
        'chat',
        'visual_search',
        'workspace_audit',
        'voice_transcribe',
        'compatibility',
        'support_device',
        'insights',
        'conversion',
        'eval',
      ],
      index: true,
    },
    query: {
      type: String,
      default: '',
      trim: true,
      maxlength: 200,
    },
    latencyMs: {
      type: Number,
      default: 0,
      min: 0,
    },
    usedAi: {
      type: Boolean,
      default: false,
    },
    fallback: {
      type: Boolean,
      default: false,
    },
    zeroResults: {
      type: Boolean,
      default: false,
    },
    conversionType: {
      type: String,
      default: '',
      trim: true,
      maxlength: 60,
    },
    aiModel: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    promptVersion: {
      type: String,
      default: '',
      trim: true,
      maxlength: 30,
    },
    cacheHit: {
      type: Boolean,
      default: false,
    },
    estimatedTokens: {
      type: Number,
      default: 0,
      min: 0,
    },
    requestId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 80,
    },
    productIds: {
      type: [String],
      default: [],
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

AiTelemetrySchema.index({ createdAt: -1, feature: 1 });

module.exports = mongoose.model('AiTelemetry', AiTelemetrySchema);
