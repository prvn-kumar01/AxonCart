const mongoose = require('mongoose');
const {
  ensureProductSyncedWithPinecone,
  removeProductFromPinecone,
} = require('../services/pineconeSync');
const groqService = require('../services/groqService');
const { DEVICE_ROLES, deriveDeviceIntelligence } = require('../utils/catalogSpecs');

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  description: {
    type: String,
    required: true,
  },
  price: {
    type: Number,
    required: true,
    min: 0,
  },
  category: {
    type: String,
    required: true,
    index: true,
  },
  deviceRole: {
    type: String,
    enum: DEVICE_ROLES,
    index: true,
  },
  specs: {
    ecosystem: { type: String, trim: true },
    ports: { type: [String], default: [] },
    wattage: { type: Number, default: 0 },
    connectivity: { type: [String], default: [] },
    displaySize: { type: String, trim: true },
    highlights: { type: [String], default: [] },
    compatibilityTags: { type: [String], default: [] },
  },
  image: {
    type: String,
    required: true,
  },
  brand: {
    type: String,
    index: true,
  },
  stock: {
    type: Number,
    default: 0,
    min: 0,
  },
  rating: {
    type: Number,
    default: 0,
    min: 0,
    max: 5,
  },
  numReviews: {
    type: Number,
    default: 0,
  },
  reviews: [
    {
      userId: mongoose.Schema.Types.ObjectId,
      userName: String,
      rating: { type: Number, min: 1, max: 5 },
      comment: String,
      verifiedPurchase: { type: Boolean, default: false },
      createdAt: { type: Date, default: Date.now },
    },
  ],
  aiReviewSummary: {
    type: String,
  },
  aiInsights: {
    bestFitFor: { type: [String], default: [] },
    skipIf: { type: [String], default: [] },
    missingInBoxNotes: { type: String },
    updatedAt: { type: Date },
  },
  seoDescription: {
    type: String,
  },
  aiBundleIds: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
    },
  ],
  aiBundleUpdatedAt: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  weaviateId: {
    type: String,
    unique: true,
    sparse: true,
  },
  pineconeId: {
    type: String,
    unique: true,
    sparse: true,
  },
  embedding: {
    type: [Number],
    select: false,
    default: undefined,
  },
});

productSchema.index({ name: 'text', description: 'text', brand: 'text', category: 'text' });
productSchema.index({ category: 1, price: 1 });
productSchema.index({ stock: 1 });
productSchema.index({ deviceRole: 1, stock: 1, rating: -1 });

const PINECONE_SYNC_FIELDS = ['name', 'description', 'category', 'brand', 'price', 'image'];

productSchema.pre('save', async function (next) {
  this._shouldSyncPinecone = this.isNew || PINECONE_SYNC_FIELDS.some(field => this.isModified(field));

  const derived = deriveDeviceIntelligence(this);
  if (!this.deviceRole) {
    this.deviceRole = derived.deviceRole;
  }
  if (!this.specs || !this.specs.ecosystem || !this.specs.highlights?.length) {
    this.specs = derived.specs;
  }
  if (!this.aiInsights || !this.aiInsights.bestFitFor?.length) {
    this.aiInsights = derived.aiInsights;
  }

  if ((this.isNew || this.isModified('description')) && (process.env.GROQ_API_KEY || process.env.GOOGLE_AI_API_KEY)) {
    try {
      const seoDesc = await groqService.generateSeoDescription(this.name, this.description, this.category);
      if (seoDesc) {
        this.seoDescription = seoDesc;
      }
    } catch (err) {
      console.error('Error generating SEO description in pre-save hook:', err);
    }
  }

  next();
});

productSchema.post('save', function (doc, next) {
  const shouldSync = doc._shouldSyncPinecone;
  delete doc._shouldSyncPinecone;
  if (!shouldSync) return next();

  ensureProductSyncedWithPinecone(doc)
    .catch(err => {
      console.error('Pinecone sync (save) failed:', err);
    })
    .finally(() => next());
});

productSchema.pre('findOneAndUpdate', function (next) {
  const update = this.getUpdate() || {};
  const directUpdates = { ...update, ...(update.$set || {}) };
  const keys = Object.keys(directUpdates);
  this._shouldSyncPinecone = PINECONE_SYNC_FIELDS.some(field => keys.includes(field));
  next();
});

productSchema.post('findOneAndUpdate', function (doc, next) {
  const shouldSync = this._shouldSyncPinecone;
  delete this._shouldSyncPinecone;
  if (!shouldSync || !doc) return next();

  ensureProductSyncedWithPinecone(doc)
    .catch(err => {
      console.error('Pinecone sync (update) failed:', err);
    })
    .finally(() => next());
});

productSchema.post('deleteOne', { document: true, query: false }, function (next) {
  const id = this && this._id;
  if (!id) return next();
  removeProductFromPinecone(id)
    .catch(err => {
      console.error('Pinecone removal (deleteOne) failed:', err);
    })
    .finally(() => next());
});

productSchema.post('findOneAndDelete', function (doc, next) {
  if (!doc) return next();
  removeProductFromPinecone(doc._id)
    .catch(err => {
      console.error('Pinecone removal (findOneAndDelete) failed:', err);
    })
    .finally(() => next());
});

const Product = mongoose.model('Product', productSchema);

module.exports = Product;
