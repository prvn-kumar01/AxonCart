const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const Product = require('../models/product');
const { deriveDeviceIntelligence } = require('../utils/catalogSpecs');

async function run() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is required');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  const products = await Product.find().lean();
  let updated = 0;

  for (const doc of products) {
    const derived = deriveDeviceIntelligence(doc);
    // eslint-disable-next-line no-await-in-loop
    await Product.updateOne(
      { _id: doc._id },
      {
        $set: {
          deviceRole: doc.deviceRole || derived.deviceRole,
          specs: doc.specs?.ecosystem ? doc.specs : derived.specs,
          aiInsights: doc.aiInsights?.bestFitFor?.length ? doc.aiInsights : derived.aiInsights,
        },
      }
    );
    updated += 1;
  }

  console.log(`Enriched ${updated} products with deviceRole, specs, and default AI insights.`);
  await mongoose.disconnect();
}

run().catch(err => {
  console.error('Failed to enrich specs:', err);
  process.exit(1);
});
