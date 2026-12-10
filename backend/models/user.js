const mongoose = require('mongoose');

const GearLockerItemSchema = new mongoose.Schema(
  {
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    deviceRole: {
      type: String,
      default: 'other',
      trim: true,
    },
    brand: {
      type: String,
      default: '',
      trim: true,
    },
    ecosystem: {
      type: String,
      default: 'Universal',
      trim: true,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum: ['customer', 'admin'],
    default: 'customer',
  },
  gearLocker: {
    type: [GearLockerItemSchema],
    default: [],
  },
  aiProfile: {
    preferredEcosystems: { type: [String], default: [] },
    avoidTags: { type: [String], default: [] },
    primaryUseCase: { type: String, default: '', trim: true, maxlength: 80 },
    budgetStyle: { type: String, enum: ['value', 'balanced', 'premium'], default: 'balanced' },
  },
  resetPasswordTokenHash: {
    type: String,
    default: null,
  },
  resetPasswordExpiresAt: {
    type: Date,
    default: null,
  },
  date: {
    type: Date,
    default: Date.now,
  },
});

module.exports = mongoose.model('User', UserSchema);
