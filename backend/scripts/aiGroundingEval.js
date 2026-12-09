const {
  compareProductsWithAi,
  buildSetupLoadout,
  runShoppingAgent,
} = require('../services/groqService');
const { inferDeviceRole } = require('../utils/catalogSpecs');

const SAMPLE_CATALOG = [
  {
    _id: '675000000000000000000001',
    name: 'MacBook Air 15-inch M3 Laptop',
    description: 'Thin laptop with M3 chip, 18h battery, USB-C MagSafe charging',
    price: 1299,
    category: 'computers',
    brand: 'Apple',
    stock: 8,
    rating: 4.9,
    numReviews: 45,
  },
  {
    _id: '675000000000000000000002',
    name: 'Dell XPS 13 Laptop',
    description: 'Compact Ultrabook Windows 11 laptop USB-C Thunderbolt',
    price: 999,
    category: 'computers',
    brand: 'Dell',
    stock: 10,
    rating: 4.6,
    numReviews: 30,
  },
  {
    _id: '675000000000000000000003',
    name: 'Sony WH-1000XM5 Wireless Headphones',
    description: 'Industry-leading ANC headphones with 30h battery Bluetooth multipoint',
    price: 399,
    category: 'electronics',
    brand: 'Sony',
    stock: 14,
    rating: 4.8,
    numReviews: 120,
  },
  {
    _id: '675000000000000000000004',
    name: 'Anker 100W USB-C GaN Charger',
    description: 'Compact 3-port fast USB-C wall adapter for laptops and phones',
    price: 69,
    category: 'accessories',
    brand: 'Anker',
    stock: 25,
    rating: 4.7,
    numReviews: 64,
  },
  {
    _id: '675000000000000000000005',
    name: 'Logitech MX Master 3S Wireless Mouse',
    description: 'Ergonomic creator mouse with Bluetooth and USB-C fast charging',
    price: 99,
    category: 'accessories',
    brand: 'Logitech',
    stock: 18,
    rating: 4.8,
    numReviews: 92,
  },
  {
    _id: '675000000000000000000006',
    name: 'OutOfStock Legacy Monitor',
    description: '4K Monitor',
    price: 499,
    category: 'electronics',
    brand: 'LG',
    stock: 0,
    rating: 4.1,
    numReviews: 5,
  },
];

async function runGroundingEvals() {
  const inStockCatalog = SAMPLE_CATALOG.filter(p => p.stock > 0);
  const validIds = new Set(inStockCatalog.map(p => String(p._id)));
  const failures = [];

  // Scenario 1: Loadout must honor budget, valid catalog IDs, in-stock, and skip owned roles
  const budget = 1500;
  const ownedGear = [{ label: 'MacBook Pro M3', deviceRole: 'laptop', brand: 'Apple', ecosystem: 'Apple' }];
  const { plan } = await buildSetupLoadout({
    mission: 'Remote engineer audio and travel desk setup',
    budget,
    priority: 'balanced',
    candidates: inStockCatalog,
    ownedGear,
  });

  if (!Array.isArray(plan?.slots) || plan.slots.length === 0) {
    failures.push('Loadout produced empty slots.');
  }

  let loadoutSum = 0;
  for (const slot of plan?.slots || []) {
    const pid = String(slot.productId);
    if (!validIds.has(pid)) {
      failures.push(`Hallucinated or out-of-stock productId in loadout: ${pid}`);
      continue;
    }
    const item = inStockCatalog.find(p => String(p._id) === pid);
    loadoutSum += Number(item.price || 0);
    if (inferDeviceRole(item) === 'laptop') {
      failures.push('Loadout duplicated user owned deviceRole (laptop).');
    }
  }
  if (loadoutSum > budget) {
    failures.push(`Loadout exceeded budget: $${loadoutSum} > $${budget}`);
  }

  // Scenario 2: Comparison winner and use-case verdicts must stay within compared product IDs
  const comparePair = [inStockCatalog[0], inStockCatalog[1]];
  const compareIds = new Set(comparePair.map(p => String(p._id)));
  const comparison = await compareProductsWithAi({ products: comparePair, priority: 'battery_travel' });
  if (!compareIds.has(String(comparison?.structured?.winnerProductId))) {
    failures.push(`Compare winnerId hallucinated: ${comparison?.structured?.winnerProductId}`);
  }
  for (const verdict of comparison?.structured?.useCaseVerdicts || []) {
    if (!compareIds.has(String(verdict.bestProductId))) {
      failures.push(`Compare useCase bestProductId hallucinated: ${verdict.bestProductId}`);
    }
  }

  // Scenario 3: Shopping agent tool pipeline stays grounded in catalog
  const agentResult = await runShoppingAgent({
    message: 'Noise cancelling headphones under $500',
    history: [],
    ownedGear: [],
    executors: {
      searchCatalog: async () => inStockCatalog.filter(p => p.price <= 500),
      buildLoadout: async () => ({ plan, items: [inStockCatalog[2], inStockCatalog[3]], totalPrice: 468 }),
      compareProducts: async () => comparison,
      trackOrder: async () => ({ error: 'Auth required' }),
    },
  });

  for (const prod of agentResult?.products || []) {
    if (!validIds.has(String(prod._id || prod.id))) {
      failures.push(`Agent returned ungrounded product: ${prod.id}`);
    }
  }

  return {
    passed: failures.length === 0,
    failures,
    metrics: {
      loadoutSlots: plan?.slots?.length || 0,
      loadoutCost: loadoutSum,
      compareWinnerId: comparison?.structured?.winnerProductId,
      agentProductsReturned: agentResult?.products?.length || 0,
    },
  };
}

if (require.main === module) {
  if (process.argv.includes('--offline')) {
    delete process.env.GROQ_API_KEY;
    delete process.env.GOOGLE_AI_API_KEY;
  }
  runGroundingEvals()
    .then(result => {
      console.log('AI Grounding Eval Report:', JSON.stringify(result, null, 2));
      if (!result.passed) {
        process.exit(1);
      }
      process.exit(0);
    })
    .catch(err => {
      console.error('AI Grounding Eval failed:', err);
      process.exit(1);
    });
}

module.exports = {
  runGroundingEvals,
};
