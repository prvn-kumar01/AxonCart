const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const Product = require('../models/product');
const { deriveDeviceIntelligence } = require('../utils/catalogSpecs');
const { embedText, EMBEDDING_TASK_TYPES } = require('../services/embeddingService');
const { upsertVectors } = require('../pineconeClient');

const ALLOWED_CATEGORIES = new Set(['computers', 'electronics', 'accessories']);
const VARIANTS = ['Edition', 'Pro', 'Studio', 'Max', 'Lite', 'Creator', 'Business', 'Plus', 'Ultra', 'SE'];

function mapCategory(rawCategory = '') {
  const lower = String(rawCategory || '').toLowerCase();
  if (/\b(laptop|macbook|desktop|pc|computer|workstation)\b/.test(lower)) return 'computers';
  if (/\b(cable|charger|hub|dock|stand|keyboard|mouse|webcam|mic|ssd|accessory|accessories)\b/.test(lower)) return 'accessories';
  if (ALLOWED_CATEGORIES.has(lower)) return lower;
  return 'electronics';
}

function normalizeEtlRow(raw) {
  const name = String(raw?.name || raw?.title || '').trim();
  const price = Number(raw?.price);
  if (!name || !Number.isFinite(price) || price <= 0) return null;

  const category = mapCategory(raw.category);
  const brand = String(raw.brand || name.split(/\s+/)[0] || 'AxonCart').trim().slice(0, 60);
  const description = String(raw.description || `${name} built for modern tech setups.`).trim().slice(0, 600);
  const image = String(raw.image || raw.imageUrl || 'https://via.placeholder.com/400').trim();
  const stock = Number.isFinite(Number(raw.stock)) ? Math.max(0, Math.floor(Number(raw.stock))) : 15;
  const rating = Number.isFinite(Number(raw.rating)) ? Math.min(5, Math.max(0, Number(raw.rating))) : 4.5;
  const numReviews = Number.isFinite(Number(raw.numReviews)) ? Math.max(0, Math.floor(Number(raw.numReviews))) : 12;

  const derived = deriveDeviceIntelligence({ name, description, category, brand, specs: raw.specs });
  return {
    name,
    description,
    price: Math.round(price * 100) / 100,
    category,
    brand,
    image,
    stock,
    rating,
    numReviews,
    deviceRole: derived.deviceRole,
    specs: derived.specs,
    aiInsights: derived.aiInsights,
  };
}

function parseCsvLine(line) {
  const cols = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      cols.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur.trim());
  return cols;
}

function loadRowsFromFile(filePath) {
  const resolved = path.resolve(process.cwd(), filePath);
  const rawText = fs.readFileSync(resolved, 'utf8');
  if (resolved.endsWith('.json')) {
    const parsed = JSON.parse(rawText);
    return Array.isArray(parsed) ? parsed : parsed.products || [];
  }
  const lines = rawText.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map(line => {
    const values = parseCsvLine(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx];
    });
    return row;
  });
}

function generateScaledTemplates(count = 1000) {
  const baseCatalog = [
    { name: 'MacBook Pro Workstation', brand: 'Apple', category: 'computers', price: 1699, description: 'USB-C Thunderbolt developer laptop with long battery life.' },
    { name: 'Dell Precision Ultrabook', brand: 'Dell', category: 'computers', price: 1199, description: 'Windows 11 portable laptop for remote work and engineering.' },
    { name: 'Sony WH Wireless Headphones', brand: 'Sony', category: 'electronics', price: 329, description: 'Active noise cancelling Bluetooth 5.3 headphones for travel and deep work.' },
    { name: 'CalDigit USB-C Hub Dock', brand: 'CalDigit', category: 'accessories', price: 249, description: 'Thunderbolt 4 USB-C docking station with 98W PD charging and dual display.' },
    { name: 'Anker GaN USB-C Charger', brand: 'Anker', category: 'accessories', price: 65, description: '100W multi-port GaN Power Delivery wall charger.' },
    { name: 'Dell UltraSharp 4K Monitor', brand: 'Dell', category: 'electronics', price: 529, description: '27-inch IPS 4K UHD USB-C ergonomic desk display.' },
    { name: 'Keychron Wireless Mechanical Keyboard', brand: 'Keychron', category: 'accessories', price: 99, description: 'Hot-swappable Bluetooth 5.1 mechanical keyboard for Mac and Windows.' },
    { name: 'Logitech Ergonomic Wireless Mouse', brand: 'Logitech', category: 'accessories', price: 95, description: 'Quiet wireless creator mouse with USB-C fast charge.' },
    { name: 'Samsung Portable NVMe SSD', brand: 'Samsung', category: 'accessories', price: 149, description: '1TB USB 3.2 Gen 2 rugged portable external SSD.' },
    { name: 'Shure Podcast USB-C Microphone', brand: 'Shure', category: 'accessories', price: 219, description: 'Dynamic XLR & USB-C streaming microphone with voice isolation.' },
  ];

  const rows = [];
  for (let i = 0; i < count; i += 1) {
    const base = baseCatalog[i % baseCatalog.length];
    const variant = VARIANTS[Math.floor(i / baseCatalog.length) % VARIANTS.length];
    const tierOffset = (i % 5) * 20;
    rows.push({
      ...base,
      name: `${base.name} ${variant} #${i + 1}`,
      price: base.price + tierOffset,
      stock: (i % 15) + 1,
      rating: Number((4.1 + (i % 9) * 0.1).toFixed(1)),
      numReviews: 5 + (i % 80),
      image: `https://via.placeholder.com/400?text=${encodeURIComponent(base.brand)}+${i + 1}`,
    });
  }
  return rows;
}

async function embedWithBackoff(text, title, maxRetries = 4) {
  let delayMs = 600;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await embedText(text, {
        taskType: EMBEDDING_TASK_TYPES.RETRIEVAL_DOCUMENT,
        title,
      });
    } catch (err) {
      if (attempt === maxRetries) throw err;
      await new Promise(resolve => setTimeout(resolve, delayMs));
      delayMs *= 2;
    }
  }
  return null;
}

async function runBatchEmbeddings({ batchSize = 100, syncPineconeIndex = false } = {}) {
  const safeBatch = Math.min(100, Math.max(1, Number(batchSize) || 100));
  const pending = await Product.find({
    $or: [{ embedding: { $exists: false } }, { embedding: { $size: 0 } }],
  })
    .limit(safeBatch)
    .lean();

  if (!pending.length) {
    return { embedded: 0, remaining: 0 };
  }

  let embedded = 0;
  const pineconePayloads = [];
  const namespace = process.env.PINECONE_NAMESPACE || '';

  for (const doc of pending) {
    const vector = await embedWithBackoff(`${doc.name}. ${doc.description}`, doc.name);
    if (Array.isArray(vector) && vector.length) {
      await Product.updateOne(
        { _id: doc._id },
        { $set: { embedding: vector, pineconeId: String(doc._id) } },
        { timestamps: false }
      );
      embedded += 1;
      pineconePayloads.push({
        id: String(doc._id),
        values: vector,
        metadata: {
          mongoId: String(doc._id),
          name: doc.name,
          category: doc.category,
          brand: doc.brand,
          price: doc.price,
        },
      });
    }
  }

  if (syncPineconeIndex && pineconePayloads.length && process.env.PINECONE_API_KEY && process.env.PINECONE_HOST) {
    await upsertVectors(pineconePayloads, namespace);
  }

  const remaining = await Product.countDocuments({
    $or: [{ embedding: { $exists: false } }, { embedding: { $size: 0 } }],
  });

  return { embedded, remaining };
}

async function runEtl({ input = '', generate = 0, embed = false, syncPineconeIndex = false, dryRun = false } = {}) {
  let rawRows = [];
  if (input) {
    rawRows = loadRowsFromFile(input);
  } else if (generate > 0) {
    rawRows = generateScaledTemplates(generate);
  }

  const normalized = rawRows.map(normalizeEtlRow).filter(Boolean);
  if (dryRun) {
    return {
      dryRun: true,
      loaded: rawRows.length,
      validNormalized: normalized.length,
      sample: normalized.slice(0, 3).map(p => ({ name: p.name, category: p.category, role: p.deviceRole, price: p.price })),
    };
  }

  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI must be set unless running --dry-run.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  try {
    let upserted = 0;
    for (let i = 0; i < normalized.length; i += 200) {
      const chunk = normalized.slice(i, i + 200);
      const ops = chunk.map(doc => ({
        updateOne: {
          filter: { name: doc.name },
          update: { $setOnInsert: doc },
          upsert: true,
        },
      }));
      if (ops.length) {
        const res = await Product.bulkWrite(ops, { ordered: false });
        upserted += res.upsertedCount || 0;
      }
    }

    let embedStats = null;
    if (embed) {
      embedStats = await runBatchEmbeddings({ batchSize: 100, syncPineconeIndex });
    }

    return { dryRun: false, processed: normalized.length, upserted, embedStats };
  } finally {
    await mongoose.connection.close();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = prefix => {
    const hit = args.find(a => a.startsWith(`${prefix}=`));
    return hit ? hit.slice(prefix.length + 1) : '';
  };

  const input = getArg('--input');
  const generate = Number(getArg('--generate')) || (!input ? 1000 : 0);
  const embed = args.includes('--embed');
  const syncPineconeIndex = args.includes('--sync-pinecone');
  const dryRun = args.includes('--dry-run');

  runEtl({ input, generate, embed, syncPineconeIndex, dryRun })
    .then(summary => {
      console.log('Catalog ETL summary:', JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch(err => {
      console.error('Catalog ETL error:', err.message || err);
      process.exit(1);
    });
}

module.exports = {
  mapCategory,
  normalizeEtlRow,
  generateScaledTemplates,
  runEtl,
};
