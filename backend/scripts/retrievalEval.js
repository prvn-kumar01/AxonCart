const fs = require('fs');
const path = require('path');

function loadSeedProducts() {
  const seedPath = path.resolve(__dirname, '../seed/productSeeds.js');
  const src = fs.readFileSync(seedPath, 'utf8');
  const products = [];
  const blockRe = /\{\s*name:\s*'([^']+)'[\s\S]*?description:\s*(?:'([^']*)'|"([^"]*)")[\s\S]*?price:\s*(\d+(?:\.\d+)?)[\s\S]*?category:\s*'([^']+)'[\s\S]*?brand:\s*'([^']+)'/g;
  let m;
  let idx = 1;
  while ((m = blockRe.exec(src)) !== null) {
    products.push({
      id: `seed-${idx}`,
      _id: `seed-${idx}`,
      name: m[1],
      description: m[2] || m[3] || '',
      price: Number(m[4]),
      category: m[5],
      brand: m[6],
      stock: 10,
      rating: 4.5,
      numReviews: 20,
    });
    idx += 1;
  }
  return products;
}

const SYNONYMS = {
  commuter: 'noise cancelling wireless headphones travel',
  office: 'ergonomic keyboard mouse desk monitor',
  podcast: 'microphone xlr usb-c studio vocal',
  streamer: 'webcam 4k microphone creator',
  creator: 'mirrorless camera 4k monitor ssd macbook pro',
  ultrabook: 'thin lightweight laptop portable macbook xps lg gram',
  docking: 'thunderbolt usb-c hub dock adapter',
  charger: 'gan fast power delivery usb-c adapter',
  earbuds: 'wireless headphones bluetooth',
  quiet: 'noise cancelling mechanical mute wireless',
  gaming: 'rtx gtx predator rog alienware legion razer',
  laptop: 'macbook xps surface gram laptop',
  macbook: 'apple laptop m2 m1 pro air',
  tablet: 'ipad galaxy tab surface',
  watch: 'smartwatch apple watch galaxy watch',
  tv: 'oled qled 4k tv monitor',
  backup: 'portable nvme ssd storage',
};

function expandTerms(text) {
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length >= 2);
  const expanded = new Set(tokens);
  for (const t of tokens) {
    if (SYNONYMS[t]) {
      SYNONYMS[t].split(/\s+/).forEach(s => expanded.add(s));
    }
  }
  return Array.from(expanded);
}

function ngrams(text, n = 3) {
  const s = `  ${String(text || '').toLowerCase()}  `;
  const grams = [];
  for (let i = 0; i <= s.length - n; i += 1) {
    grams.push(s.slice(i, i + n));
  }
  return grams;
}

function trigramVec(text, dim = 256) {
  const vec = new Array(dim).fill(0);
  const expandedText = `${text} ${expandTerms(text).join(' ')}`;
  for (const g of ngrams(expandedText, 3)) {
    let h = 0;
    for (let i = 0; i < g.length; i += 1) h = (h * 33 + g.charCodeAt(i)) % dim;
    vec[Math.abs(h)] += 1;
  }
  const norm = Math.hypot(...vec);
  return norm ? vec.map(v => v / norm) : vec;
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += a[i] * b[i];
  return s;
}

function keywordRetrieve(queryText, catalog, maxPrice = null) {
  const clean = String(queryText || '').replace(/(?:under|below|max|less than)\s*\$?\s*\d+/gi, '').trim();
  const tokens = clean.toLowerCase().split(/\s+/).filter(t => t.length >= 2);
  if (!tokens.length) return [];

  return catalog
    .filter(p => (Number.isFinite(maxPrice) ? p.price <= maxPrice : true))
    .map(p => {
      const hay = `${p.name} ${p.description} ${p.brand} ${p.category}`.toLowerCase();
      let hits = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) hits += p.name.toLowerCase().includes(tok) ? 2 : 1;
      }
      return { item: p, score: hits };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(x => x.item);
}

function vectorRetrieve(queryText, catalog, catalogVecs, maxPrice = null) {
  const clean = String(queryText || '').replace(/(?:under|below|max|less than)\s*\$?\s*\d+/gi, '').trim();
  const qVec = trigramVec(clean);
  return catalog
    .map((p, idx) => ({ item: p, score: dot(qVec, catalogVecs[idx]) }))
    .filter(x => (Number.isFinite(maxPrice) ? x.item.price <= maxPrice : true) && x.score >= 0.36)
    .sort((a, b) => b.score - a.score)
    .slice(0, 20)
    .map(x => x.item);
}

function fuseRRF(vectorDocs, keywordDocs, k = 60) {
  if (!keywordDocs.length) return vectorDocs;
  if (!vectorDocs.length) return keywordDocs;
  const scores = new Map();
  const byId = new Map();
  vectorDocs.forEach((doc, idx) => {
    byId.set(doc.id, doc);
    scores.set(doc.id, (scores.get(doc.id) || 0) + 1 / (k + idx + 1));
  });
  keywordDocs.forEach((doc, idx) => {
    if (!byId.has(doc.id)) byId.set(doc.id, doc);
    scores.set(doc.id, (scores.get(doc.id) || 0) + 0.85 / (k + idx + 1));
  });
  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => byId.get(id));
}

function evaluateStrategy(queries, retrieverFn) {
  let recallHits = 0;
  let mrrSum = 0;
  let ndcgSum = 0;
  let positiveCount = 0;
  let zeroCorrect = 0;
  let zeroTotal = 0;

  for (const q of queries) {
    const results = retrieverFn(q).slice(0, 10);
    const resultNames = results.map(r => r.name);

    if (q.expectZero) {
      zeroTotal += 1;
      const top5Exact = resultNames.slice(0, 5).some(name => q.relevantNames.includes(name));
      if (!top5Exact && resultNames.length === 0) zeroCorrect += 1;
      continue;
    }

    positiveCount += 1;
    const relevantSet = new Set(q.relevantNames);
    const top5 = resultNames.slice(0, 5);
    if (top5.some(name => relevantSet.has(name))) {
      recallHits += 1;
    }

    const firstRank = resultNames.findIndex(name => relevantSet.has(name));
    if (firstRank !== -1) {
      mrrSum += 1 / (firstRank + 1);
    }

    let dcg = 0;
    resultNames.forEach((name, idx) => {
      if (relevantSet.has(name)) {
        dcg += 1 / Math.log2(idx + 2);
      }
    });
    const idealCount = Math.min(relevantSet.size, 10);
    let idcg = 0;
    for (let i = 0; i < idealCount; i += 1) {
      idcg += 1 / Math.log2(i + 2);
    }
    ndcgSum += idcg > 0 ? dcg / idcg : 0;
  }

  return {
    totalPositiveQueries: positiveCount,
    recallAt5: positiveCount ? Number((recallHits / positiveCount).toFixed(4)) : 0,
    mrr: positiveCount ? Number((mrrSum / positiveCount).toFixed(4)) : 0,
    ndcgAt10: positiveCount ? Number((ndcgSum / positiveCount).toFixed(4)) : 0,
    zeroResultPrecision: zeroTotal ? Number((zeroCorrect / zeroTotal).toFixed(4)) : 1,
  };
}

function runRetrievalEval({ writeReport = false } = {}) {
  const goldenPath = path.resolve(__dirname, '../../eval/goldenQueries.json');
  const dataset = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
  const queries = dataset.queries || [];
  const catalog = loadSeedProducts();
  const catalogVecs = catalog.map(p => trigramVec(`${p.name} ${p.description} ${p.brand} ${p.category}`));

  const keywordOnly = evaluateStrategy(queries, q => keywordRetrieve(q.query, catalog, q.maxPrice));
  const vectorOnly = evaluateStrategy(queries, q => vectorRetrieve(q.query, catalog, catalogVecs, q.maxPrice));
  const hybridRrf60 = evaluateStrategy(queries, q =>
    fuseRRF(vectorRetrieve(q.query, catalog, catalogVecs, q.maxPrice), keywordRetrieve(q.query, catalog, q.maxPrice), 60)
  );
  const hybridRrf20 = evaluateStrategy(queries, q =>
    fuseRRF(vectorRetrieve(q.query, catalog, catalogVecs, q.maxPrice), keywordRetrieve(q.query, catalog, q.maxPrice), 20)
  );

  const report = {
    catalogCount: catalog.length,
    queryCount: queries.length,
    passed: hybridRrf60.recallAt5 >= 0.85 && hybridRrf60.recallAt5 >= keywordOnly.recallAt5,
    results: {
      keywordOnly,
      vectorOnly,
      hybridRrf60,
      hybridRrf20,
    },
  };

  if (writeReport) {
    const md = [
      '# Retrieval & AI Grounding Evaluation Report',
      '',
      `> Evaluated on **${queries.length}** labeled golden queries across **${catalog.length}** seeded catalog SKUs (\`eval/goldenQueries.json\`).`,
      '',
      '| Strategy | Recall@5 | MRR | nDCG@10 | Zero-Result Precision |',
      '| :--- | :--- | :--- | :--- | :--- |',
      `| Keyword-Only Regex | ${(keywordOnly.recallAt5 * 100).toFixed(1)}% | ${keywordOnly.mrr} | ${keywordOnly.ndcgAt10} | ${(keywordOnly.zeroResultPrecision * 100).toFixed(1)}% |`,
      `| Vector-Only (Trigram Concept Sim) | ${(vectorOnly.recallAt5 * 100).toFixed(1)}% | ${vectorOnly.mrr} | ${vectorOnly.ndcgAt10} | ${(vectorOnly.zeroResultPrecision * 100).toFixed(1)}% |`,
      `| **Hybrid RRF (k=60)** | **${(hybridRrf60.recallAt5 * 100).toFixed(1)}%** | **${hybridRrf60.mrr}** | **${hybridRrf60.ndcgAt10}** | **${(hybridRrf60.zeroResultPrecision * 100).toFixed(1)}%** |`,
      `| Hybrid RRF (k=20) | ${(hybridRrf20.recallAt5 * 100).toFixed(1)}% | ${hybridRrf20.mrr} | ${hybridRrf20.ndcgAt10} | ${(hybridRrf20.zeroResultPrecision * 100).toFixed(1)}% |`,
      '',
      '## Grounding & Security CI Gate',
      '- Run `npm --prefix backend run eval:ai -- --offline` and `npm --prefix backend run eval:retrieval` on every PR.',
      '- Requires >= 95% catalog grounding, 100% budget ceiling compliance, prompt-injection resilience, and session-scoped order authorization.',
    ].join('\n');
    fs.writeFileSync(path.resolve(__dirname, '../../eval/REPORT.md'), md, 'utf8');
  }

  return report;
}

if (require.main === module) {
  const writeReport = process.argv.includes('--write-report');
  const report = runRetrievalEval({ writeReport });
  console.log('Retrieval Eval Report:', JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

module.exports = {
  runRetrievalEval,
  loadSeedProducts,
};
