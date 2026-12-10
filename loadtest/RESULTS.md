# Load Test & Concurrency Benchmark Results

> Record measured numbers directly from your local Docker Compose stack (`AI_PROVIDER=mock`) and light 5-VU deployed smoke runs. Never estimate unmeasured capacity.

## Target Environment Template
- **Local Stack:** Docker Compose (`backend`, `mongodb:6.0`, `redis:7-alpine`)
- **AI Mode:** `AI_PROVIDER=mock` (`AI_MOCK_DELAY_MS=350`)
- **Catalog Size:** _Fill after `npm --prefix backend run etl:catalog`_

## Endpoint Latency & Throughput (Pending Local Run)

| Endpoint | Profile | Requests/s (RPS) | p50 Latency | p95 Latency | p99 Latency | Error Rate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/products` | 10 → 50 → 100 VUs | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| `GET /api/search` (Cold / Warm) | 10 → 50 → 100 VUs | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| `POST /api/checkout/quote` | 10 → 30 VUs | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |

## Concurrency & Idempotency Verification

- **Jest Unit Simulation (`backend/__tests__/productionReadiness.spec.js`):**
  - 100 parallel `POST /api/checkout/create-order` calls targeting a single-unit (`stock = 1`) SKU with distinct `Idempotency-Key` headers verify `1` `201 Created`, `99` `409 Conflict`, final stock `0`, and `0` oversells.
  - 10 parallel retries sharing the same `Idempotency-Key` verify `1` order charge and atomic deduplication.
- **k6 Live Docker Verification (`loadtest/concurrency.js`):** _Run against local Docker Compose MongoDB to confirm wire-level throughput._
