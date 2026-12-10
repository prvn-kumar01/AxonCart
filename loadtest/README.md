# Load Testing & Concurrency Proofs (`k6`)

Run heavy load tests against your **local Docker Compose stack** with `AI_PROVIDER=mock` so free cloud quotas (Atlas 100 ops/sec, Groq/Gemini RPM/RPD, Upstash 500K commands) are never exhausted.

## 1. Start Local Stack in Mock AI Mode
```bash
# In backend/.env or shell:
# AI_PROVIDER=mock
# AI_MOCK_DELAY_MS=350
docker compose up -d
npm --prefix backend run seed
```

## 2. Run Scripts
```bash
# Browse + Product Detail (10 -> 50 -> 100 VUs)
k6 run loadtest/browse.js

# Light 5-VU Smoke Test against deployed URL
k6 run -e BASE_URL=https://your-app.onrender.com -e SMOKE=1 loadtest/browse.js

# Hybrid / Keyword Search Benchmark
k6 run loadtest/search.js

# Authoritative Checkout Quote Benchmark
k6 run -e PRODUCT_ID=<mongo_product_id> loadtest/checkout.js

# 100-Way Oversell Concurrency Test (Target SKU must have stock = 1)
k6 run -e TARGET_PRODUCT_ID=<stock_1_product_id> loadtest/concurrency.js
```
