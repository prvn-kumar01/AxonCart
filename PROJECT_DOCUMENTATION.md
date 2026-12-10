# AxonCart: Agentic AI Commerce Platform — Complete Architecture, Features & Tech Stack

> **Live Production App:** **[https://axoncart.onrender.com](https://axoncart.onrender.com)** · **Live Swagger API Docs:** **[https://axoncart.onrender.com/api-docs](https://axoncart.onrender.com/api-docs)** · **Health Endpoint:** **[https://axoncart.onrender.com/api/health](https://axoncart.onrender.com/api/health)**
>
> **AxonCart** is a production-hardened MERN + Applied Agentic AI e-commerce platform combining deterministic catalog/cart/order verification with multi-pass Groq LLM orchestration, Llama 4 Vision audits, Groq Whisper voice search, Gemini semantic embeddings + Pinecone RRF search, Stripe/Demo atomic checkout, and automated anti-hallucination CI gates.

---

## Table of Contents

1. [Executive Overview & Key Differentiators](#1-executive-overview--key-differentiators)
2. [Complete Technology Stack](#2-complete-technology-stack)
3. [System & Deployment Architecture](#3-system--deployment-architecture)
   - [3.1 Unified Single-Origin Production Topology (Render Free + Atlas)](#31-unified-single-origin-production-topology-render-free--atlas)
   - [3.2 Multi-Layer Request, Cache & Queue Architecture](#32-multi-layer-request-cache--queue-architecture)
   - [3.3 AI Orchestration, Circuit Breakers & Grounding Pipeline](#33-ai-orchestration-circuit-breakers--grounding-pipeline)
   - [3.4 2-Pass Setup Planner -> Critic -> Refiner & Atomic Checkout Sequence](#34-2-pass-setup-planner---critic---refiner--atomic-checkout-sequence)
4. [Complete Feature Breakdown](#4-complete-feature-breakdown)
   - [4.1 Applied AI & Multimodal Suite](#41-applied-ai--multimodal-suite)
   - [4.2 Hybrid Search, Discovery & Recommendations](#42-hybrid-search-discovery--recommendations)
   - [4.3 Cart, Dynamic Bundling, Checkout & Fulfillment](#43-cart-dynamic-bundling-checkout--fulfillment)
   - [4.4 Authentication, Security & Zero-Budget Resilience](#44-authentication-security--zero-budget-resilience)
   - [4.5 Admin Operations & AI Control Tower](#45-admin-operations--ai-control-tower)
5. [Frontend Pages, Contexts & Component Architecture](#5-frontend-pages-contexts--component-architecture)
6. [Database Schema Architecture (MongoDB / Mongoose)](#6-database-schema-architecture-mongodb--mongoose)
7. [Complete Backend API Reference](#7-complete-backend-api-reference)
8. [Evaluation Benchmarks, Security & Load Testing](#8-evaluation-benchmarks-security--load-testing)
9. [Complete Repository Map](#9-complete-repository-map)
10. [Quick Start, Environment Variables & CI/CD](#10-quick-start-environment-variables--cicd)

---

## 1. Executive Overview & Key Differentiators

Instead of functioning as a generic CRUD storefront or an unconstrained LLM wrapper, **AxonCart** solves real hardware buyer uncertainty (compatibility conflicts, wattage/port shortages, missing chargers/docks, spec overload, and checkout overselling) using **strict server-authoritative verification**:

| Capability | Basic Storefront / Naive Chatbot | AxonCart Architecture |
| :--- | :--- | :--- |
| **Catalog Grounding & Pricing** | Unconstrained LLM output; prices and SKUs can hallucinate | Server-side MongoDB ID hydration, `zod` schema validation (`parseJsonWithZod`), live DB stock enforcement, and strict budget caps. |
| **Setup Engineering** | Single-shot text recommendation | **2-Pass Planner → Critic → Refiner** SSE workflow (`buildSetupLoadoutWithCritic`) + deterministic port/hub/power topology (`SetupBlueprintGraph`). |
| **Search & Zero-Result Handling** | Basic SQL/regex matching | **Hybrid Semantic + Keyword Search** combining Gemini `gemini-embedding-001` (`768d`) Pinecone vectors + MongoDB regex via **Reciprocal Rank Fusion** (`RRF_K = 60`) + `relaxedAlternatives` rescue. |
| **Multimodal Interaction** | Text-only search/chat | **Llama 4 Vision** (`meta-llama/llama-4-scout-17b-16e-instruct`) for Desk Photo Audits & Visual Gear Search + **Groq Whisper** (`whisper-large-v3-turbo`) voice search & chat. |
| **Decision Intelligence** | Static spec tables | **3-Persona Expert Debate** (`Aria`, `Marcus`, `Dev`), **"Should You Buy This?" Regret Predictor**, and Gear Locker compatibility audits. |
| **Persistent Buyer Memory** | Stateless sessions | MongoDB-backed **Gear Locker** (`user.gearLocker`), **Buyer AI Memory** (`user.aiProfile`), and **Saved AI Chat Sessions** (`Conversation`). |
| **Checkout & Concurrency** | Naive client-trusted totals | Server-computed totals + automatic `SETUP_BUNDLE_8` (`8%` off, `$150` cap), Stripe PaymentIntents + HMAC webhooks, atomic stock decrements (`stock: { $gte: qty }`) + rollback, and `Idempotency-Key` deduplication. |
| **AI Cost & Uptime Resilience** | Single API key, unbounded bills, crashes on 429 | **Provider Circuit Breakers**, daily quota routing (`80%` threshold → Gemini fallback), Redis + local 64-dim trigram **Semantic Cache**, `AI_PROVIDER=mock` offline mode, and `QUEUE_MODE=inline`. |
| **Quality & Anti-Hallucination Gate** | Manual testing | Automated offline/live **AI Grounding Eval** (`eval:ai`), **160-Query Retrieval Eval** (`eval:retrieval`), **k6 Concurrency Tests**, and Playwright E2E wired into CI and Admin UI. |

---

## 2. Complete Technology Stack

### Frontend (`axoncart-frontend` `v1.1.0`)
| Technology | Purpose |
| :--- | :--- |
| **React `18.3.1` & React DOM `18.3.1`** | Component UI runtime with `React.lazy` route-level code splitting. |
| **Vite `8.4.2` & `@vitejs/plugin-react` `6.3.1`** | Production bundler & local dev server (`:3000`) proxying `/api` to Express (`:8000`). |
| **Material-UI `5.15.20` + Emotion** | Theme system (`Poppins`), Cards, Drawers, Stepper, Snackbars, and responsive layouts. |
| **React Router DOM `6.23.1`** | Client-side routing across `21` explicit storefront, AI, account, and admin pages + 404 fallback. |
| **React Context API** | Dedicated providers: `AuthContext`, `CompareContext`, `GearLockerContext`, and `NotificationProvider`. |
| **Axios `1.7.2`** | HTTP client (`withCredentials: true`) with exponential retry wrapper (`withRetry`) for cold starts. |
| **Stripe Elements (`@stripe/react-stripe-js`, `@stripe/stripe-js`)** | Live PCI-compliant card payments alongside Demo Card fallback (`react-credit-cards-2`). |
| **Browser `MediaRecorder` (`src/utils/voiceRecorder.js`)** | Captures audio blobs in WebM/WAV/OGG/MP3/M4A for Whisper transcription. |
| **`@sentry/react` & `web-vitals`** | Frontend error telemetry and Core Web Vitals capture. |

### Backend (`axoncart-backend` `v1.1.1`)
| Technology | Purpose |
| :--- | :--- |
| **Node.js `22` & Express `4.19.2`** | Single-origin REST + Server-Sent Events (SSE) API server (also serves compiled Vite `dist/` in production). |
| **MongoDB & Mongoose `8.16.3`** | Operational store for `Product`, `User`, `Order`, `Conversation`, and `AiTelemetry` collections. |
| **Redis (`ioredis` `6.1.1`)** | Optional response/embedding cache and sliding rate-limit counters with transparent in-memory `Map` fallback. |
| **BullMQ `6.7.13`** | Optional background worker queues (`emails`, `vector-sync`, `ai-enrichment`) with **`QUEUE_MODE=inline`** toggle for zero-polling free-tier deployments. |
| **JWT (`jsonwebtoken` `9.0.2`) & `bcryptjs` `2.4.3`** | Stateless authentication stored in `HttpOnly`, `SameSite=Lax` cookies (`axon_auth_token`) + Bearer fallback. |
| **Security & Validation** | `express-validator`, custom security headers middleware, `csrfOriginCheck`, magic-byte upload verifier ([mediaValidation.js](backend/utils/mediaValidation.js)), and regex escaping. |
| **Stripe & Email** | Stripe PaymentIntents + raw-body HMAC-SHA256 webhooks (`webhooks.js`); Resend REST API with `nodemailer` SMTP and structured log fallback (`emailService.js`). |
| **Observability & API Docs** | `pino` JSON logger (redacting cookies, passwords, tokens, reset codes), custom route p50/p95 histograms + optional Langfuse export ([llmTracer.js](backend/services/llmTracer.js)), `@sentry/node`, `swagger-jsdoc`, `swagger-ui-express`, [openapi.yaml](openapi.yaml). |

### AI, Multimodal & Retrieval Stack
| Model / Tool | Role in AxonCart |
| :--- | :--- |
| **`llama-3.3-70b-versatile` (`SMART_MODEL` via `groq-sdk`)** | Tool-calling Shopping Concierge, 2-4 item Comparison Matrix, Setup Loadout Planner, 3-Persona Expert Debate. |
| **`llama-3.1-8b-instant` (`FAST_MODEL` via `groq-sdk`)** | Setup Critic pass, Regret Predictor (`aiInsights`), Review Pros/Cons summarization, Compatibility trade-off notes, SEO preview, Post-purchase support. |
| **`meta-llama/llama-4-scout-17b-16e-instruct` (`VISION_MODEL`)** | Visual Gear Search (`POST /api/ai/visual-search`) and 4-metric Desk Photo AI Audit (`POST /api/ai/workspace-audit`). |
| **`whisper-large-v3-turbo` (`WHISPER_MODEL`)** | Multilingual Speech-to-Text (`POST /api/ai/voice-transcribe`) in header search and AI drawer. |
| **`gemini-2.0-flash` (`@google/generative-ai`)** | Automatic chat/JSON fallback when Groq circuit is open, keys are missing, or quota approaches ceiling. |
| **`models/gemini-embedding-001` (`768d`)** | L2-normalized semantic embeddings (`RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY`) stored in Pinecone serverless index. |
| **`zod` `4.6.7`** | Strict runtime JSON schema enforcement (`parseJsonWithZod`) across all structured AI outputs. |
| **Pinecone / Weaviate / FAISS Utilities** | Primary Pinecone vector sync (`pineconeSync.js`) + batch ETL (`etl-catalog.js`), plus optional Weaviate and local `faiss-node` CLI scripts. |

### Quality, Load Testing & DevOps
- **Testing:** Jest + Supertest (`13` backend suites), Jest + React Testing Library (`13` frontend suites), Playwright Chromium E2E ([e2e/storefront.spec.js](e2e/storefront.spec.js)).
- **Evaluations:** `aiGroundingEval.js` (hallucination, budget lock, adversarial prompt injection & order auth checks) and `retrievalEval.js` (`160`-query Recall@5 / MRR / nDCG@10 benchmark).
- **Load Testing:** `k6` scripts (`browse.js`, `search.js`, `checkout.js`, `concurrency.js` 100-VU oversell check).
- **Deployment & CI/CD:** Multi-stage Docker (`render.Dockerfile`, `render.yaml`, `Dockerfile`, `backend/Dockerfile`, `docker-compose.yml`), Prettier, and 7-job GitHub Actions pipeline ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

---

## 3. System & Deployment Architecture

### 3.1 Unified Single-Origin Production Topology (Render Free + Atlas)

In production at **[https://axoncart.onrender.com](https://axoncart.onrender.com)** (defined via [render.yaml](render.yaml) and [render.Dockerfile](render.Dockerfile)), a single hardened Node 22 container serves **both** the compiled React Vite SPA (`/app/dist`) and the Express API (`/api/*`). This single-origin layout eliminates third-party cookie rejection for `HttpOnly` auth cookies and preserves clean CORS + SSE streaming behind Render's TLS proxy.

```mermaid
flowchart TB
    Browser["Buyer / Admin Browser<br/>https://axoncart.onrender.com"] -->|HTTPS / SSE / Same-Origin Cookie| Proxy["Render Edge TLS Proxy"]
    Proxy --> Server["Unified Node 22 Container (:8000)<br/>Express 4 + SERVE_FRONTEND_DIST=true"]

    Server -->|"GET / & SPA Routes"| StaticDist["Compiled React 18 + MUI Bundle<br/>(/app/dist/index.html)"]
    Server -->|"/api-docs"| Swagger["OpenAPI 3.0 Swagger UI"]
    Server -->|"/api/* & SSE Streams"| Router["Express Middleware & Route Layer<br/>Headers · CSRF Guard · Rate Limiters · p50/p95 Tracer"]

    Router --> Atlas[("MongoDB Atlas M0<br/>5 Collections + 71 Seeded SKUs")]
    Router -->|"Primary LLM / Vision / Whisper"| Groq["Groq Cloud API"]
    Router -->|"Embeddings & Fallback LLM"| Gemini["Google Gemini API"]
    Router -.->|"Optional Vector Sync"| Pinecone[("Pinecone Serverless Index")]
    Router -.->|"Optional Free Cache (QUEUE_MODE=inline)"| Upstash[("Upstash Redis")]
    Router -.->|"Optional Sampled Traces (25%)"| Langfuse["Langfuse Hobby"]
    Router -->|"Payments & Email"| Payments["Stripe PaymentIntents / Demo Mode & Resend/SMTP"]
```

### 3.2 Multi-Layer Request, Cache & Queue Architecture

```mermaid
flowchart LR
    Req["Incoming /api Request"] --> Ctx["requestContextMiddleware<br/>X-Request-Id + Route Histogram"]
    Ctx --> Sec["securityHeaders + cors + csrfOriginCheck"]
    Sec --> Parse["Scoped Body Parsers<br/>100kb default · 6mb Visual/Audio"]
    Parse --> RL["Rate Limiter<br/>Redis Sliding Counter -> Map Fallback"]
    RL --> Route["Domain Route Handler"]

    Route -->|"Read-heavy / AI Query"| SemCache{"Semantic & Exact Cache<br/>Redis SHA-1 -> Local 64d Trigram >= 0.95"}
    SemCache -->|Hit| FastResp["Return Cached Grounded Payload + Update Savings Metrics"]
    SemCache -->|Miss| Orchestrator["AI Resilience + DB Grounding"]

    Route -->|"Async Side Effect"| Queue{"QUEUE_MODE == inline?"}
    Queue -->|Yes / No Redis| InlineExec["Direct Non-Blocking Execution<br/>Zero Redis Command Polling"]
    Queue -->|No + Redis Ready| BullMQ["BullMQ Queues (3 retries + backoff)<br/>emails · vector-sync · ai-enrichment"]
```

### 3.3 AI Orchestration, Circuit Breakers & Grounding Pipeline

Every AI endpoint routes through [groqService.js](backend/services/groqService.js), [aiResilience.js](backend/services/aiResilience.js), [aiSchemas.js](backend/services/aiSchemas.js), and [catalogSpecs.js](backend/utils/catalogSpecs.js) so provider outages or invalid JSON never break user flows:

1. **Sanitization & Upload Guard:** Text inputs pass `sanitizeText()` (length-capped); visual/audio uploads pass binary magic-byte inspection ([mediaValidation.js](backend/utils/mediaValidation.js)) verifying true `PNG`/`JPEG`/`WEBP`/`WEBM`/`WAV`/`MP3`/`OGG`/`M4A` headers.
2. **Quota & Circuit Check:** `getProviderQuotaDecision('groq')` monitors daily usage (`GROQ_DAILY_CAP`, switching preferred primary to Gemini at `80%` capacity); `isCircuitOpen()` trips for `30s` (or `Retry-After` header duration) after `5` errors in `60s` or an immediate HTTP `429`.
3. **Structured Output Enforcement:** LLM responses pass strict regex JSON extraction (`extractJsonObject`) and Zod validation (`parseJsonWithZod`).
4. **Catalog ID Hydration & Fallback:** Every recommended product ID is verified against live in-stock MongoDB records (`hydrateAndValidateIds`); prices are read exclusively from the database, never from LLM text. If no AI provider responds (or `AI_PROVIDER=mock`), deterministic spec/category/budget scorers produce valid, tested results.

### 3.4 2-Pass Setup Planner -> Critic -> Refiner & Atomic Checkout Sequence

```mermaid
sequenceDiagram
    actor Buyer
    participant UI as "Setup Builder / Cart UI"
    participant API as "Express /api/ai & /api/checkout"
    participant LLM as "Groq Planner (70b) + Critic (8b)"
    participant Specs as "catalogSpecs & MongoDB"

    Buyer->>UI: Mission, Budget cap, Gear Locker & AI Memory
    UI->>API: POST /api/ai/loadout/stream (SSE, X-Accel-Buffering: no)
    API->>Specs: Scan in-stock catalog & existing Gear Locker roles
    API-->>UI: event: status ("retrieve")
    API->>LLM: Pass 1 Planner (LoadoutPlanSchema, budget <= target)
    LLM-->>API: Initial role slots + productIds
    API-->>UI: event: status ("critic")
    API->>Specs: evaluateSetupConnections() + USB-C port/power audit
    API->>LLM: Pass 2 Critic (LoadoutCritiqueSchema)
    opt Insufficient ports & remaining budget allows hub
        API->>Specs: Deterministic USB-C hub injection within budget
    end
    API-->>UI: event: status ("verify") + event: result (Blueprint Graph + swaps)
    Buyer->>UI: Add Bundle -> Checkout
    UI->>API: POST /api/checkout/quote (Auto SETUP_BUNDLE_8 -8%, max $150)
    UI->>API: POST /api/checkout/create-order (Idempotency-Key + atomic stock lock)
    API->>Specs: findOneAndUpdate({ stock: { $gte: qty } }, { $inc: { stock: -qty } })
    API-->>UI: 201 Created (FE-xxxxxx) + async confirmation email
```

---

## 4. Complete Feature Breakdown

### 4.1 Applied AI & Multimodal Suite

1. **Streaming Tool-Calling Shopping Concierge ([AiShoppingAssistant.jsx](src/components/AiShoppingAssistant.jsx), `POST /api/ai/chat/stream` & `/api/ai/chat`):**
   - Persistent floating drawer supporting natural text, **Voice** capture, and **Visual Photo** upload.
   - Executes a multi-turn tool-calling loop with up to 4 grounded server tools:
     - `search_catalog` (hybrid catalog search)
     - `build_loadout` (grounded bundle builder)
     - `compare_products` (spec matrix comparison)
     - `track_user_order` (**session-locked** to `req.user.id`/`req.user.email` to block broken object authorization).
   - Authenticated users automatically save and resume conversations (`GET/DELETE /api/ai/conversations`, storing up to 40 turns per session).
2. **Setup Loadout Architect + Hardware Blueprint Graph ([SetupLoadoutBuilder.jsx](src/components/SetupLoadoutBuilder.jsx), [SetupBlueprintGraph.jsx](src/components/SetupBlueprintGraph.jsx)):**
   - Streams Planner → Critic → Refiner steps over SSE (`POST /api/ai/loadout/stream`, automatic JSON fallback to `POST /api/ai/loadout`).
   - `evaluateSetupConnections()` builds an interactive visual topology graph (`hosts`, `displays`, `peripherals`, `audio`, `power_hubs`), detects port saturation or missing hubs, injects affordable compatible hubs within remaining budget, and supports live per-slot upgrades/downgrades (`POST /api/ai/loadout/swap`).
3. **Workspace Desk Photo AI Audit ([WorkspaceAudit.jsx](src/pages/WorkspaceAudit.jsx), `POST /api/ai/workspace-audit`):**
   - Analyzes uploaded desk setup photos (`PNG`/`JPEG`/`WebP` <= 4MB) with Llama 4 Vision (`VISION_MODEL`).
   - Generates a 4-dimension scorecard (`ergonomics`, `chargingPower`, `audioFocus`, `cableReadiness`), diagnosed desk bottlenecks, and **3 live-priced, catalog-grounded upgrade tiers** (`Essential Fix`, `Productivity Boost`, `Creator Dream`) with 1-click bundle add-to-cart.
4. **Visual Gear Search ([NavigationBar.jsx](src/components/NavigationBar.jsx), `POST /api/ai/visual-search`):**
   - Header photo search button triggers `analyzeGearImage()` to identify device category, brand, keywords, and compatibility accessories directly from a user image.
5. **Multilingual Groq Whisper Voice Search & Chat ([voiceRecorder.js](src/utils/voiceRecorder.js), `POST /api/ai/voice-transcribe`):**
   - Captures audio via `MediaRecorder` (`<= 4.5MB` in WebM/WAV/MP3/OGG/M4A) and transcribes via `whisper-large-v3-turbo` (`Groq.toFile`) cleanly in both header search and the AI assistant.
6. **Smart Side-by-Side Comparison & Multi-Persona Expert Debate ([CompareModal.jsx](src/components/CompareModal.jsx), [CompareBar.jsx](src/components/CompareBar.jsx)):**
   - Compares 2–4 products (`POST /api/ai/compare`, Redis + semantic cached) across goal priorities (`all`, `gaming`, `battery_travel`, `creator`, `value`).
   - **Expert Debate (`POST /api/ai/compare/debate`):** Simulates 3 grounded buyer personas—**Aria** (*Travel & Battery Minimalist*), **Marcus** (*Performance & Specs Engineer*), and **Dev** (*Value Accountant*)—alongside Buyer AI Memory to deliver arguments, consensus winner ID, and confidence score.
7. **Regret Predictor, Review Intelligence & Cart Compatibility Engine ([ProductDetails.jsx](src/pages/ProductDetails.jsx), [Cart.jsx](src/pages/Cart.jsx)):**
   - `GET /api/products/:id/insights`: Infers `deviceRole` and structured hardware specs, generating `bestFitFor`, `skipIf`, and `missingInBoxNotes` (`24h` cache).
   - `POST /api/products/:id/reviews`: Moderates spam/promotional URLs (`checkReviewQuality`), verifies prior customer purchases (`Order.exists`), recalculates ratings, and triggers `ai-enrichment` queue to refresh verified-buyer Pros & Cons summaries (`aiReviewSummary`).
   - `POST /api/ai/compatibility`: Deterministically checks ecosystem alignment (`USB-C`, `MagSafe`, `Thunderbolt`, battery/display rules via `checkDeterministicCompatibility`) across cart items, target product, and saved Gear Locker items.
8. **Gear Locker & Buyer AI Memory Profile ([GearLocker.jsx](src/pages/GearLocker.jsx)):**
   - Lets shoppers save hardware they already own (`user.gearLocker`, synced with `localStorage('axonGearLocker')` for guests) plus preferences (`preferredEcosystems`, `avoidTags`, `primaryUseCase`, `budgetStyle`) so AI avoids duplicate roles and tailors debates/setups.

### 4.2 Hybrid Search, Discovery & Recommendations

- **Catalog & Filtering (`/`, `/shop`, `/product/:id`):** Server pagination, category filtering, in-stock filter, featured toggle, sorting (`priceLow`, `priceHigh`, `rating`, newest), pre-seeded with `71` hardware & desk-accessory SKUs ([productSeeds.js](backend/seed/productSeeds.js)).
- **Hybrid RRF Search (`GET /api/search`):** Embeds queries via `gemini-embedding-001` (`768d`), queries Pinecone top candidates in parallel with escaped MongoDB regex matching, and merges rankings using **Reciprocal Rank Fusion** (`RRF_K = 60` via `fuseHybridResults`).
- **Zero-Result Rescue:** `findRelaxedAlternatives()` widens price ceilings (`±25%`) and surfaces top-rated in-stock items whenever exact queries yield 0 hits.
- **Similar & Cart Recommendations (`GET /api/products/:id/similar`, `POST /api/products/recommendations`):** Queries Pinecone vector neighbors (or centroid averages across multi-item carts) with deterministic Jaccard + category/brand/price fallback.

### 4.3 Cart, Dynamic Bundling, Checkout & Fulfillment

- **Auto-Validated Cart (`App.jsx`, `Cart.jsx`):** Saves to `localStorage('axonCart')` and validates stale/deleted IDs on boot via `POST /api/products/validate`.
- **Dynamic Bundle Discount (`POST /api/checkout/quote`):** Unlocks **`SETUP_BUNDLE_8`** (**8% off, up to `$150` cap**) automatically whenever the cart mixes `>= 2` distinct `deviceRole` groups with subtotal `>= $100`; suggests exact companion savings when `1` role is in cart.
- **Dual Payment + Atomic Inventory Locking (`POST /api/checkout/create-payment-intent`, `POST /api/checkout/create-order`, `POST /api/webhooks/stripe`):**
  - Supports live Stripe Elements (`PaymentIntent` + raw-body HMAC-SHA256 webhook verification within a `300s` replay window) and **Demo Card Checkout** (`4242 4242 4242 4242` with Luhn/expiry/CVC validation) when Stripe keys are absent.
  - Prevents double-orders via `Idempotency-Key` + `paymentIntentId` deduplication.
  - Atomically decrements stock (`Product.findOneAndUpdate({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })`) with full compensating rollback (`releaseInventory()`) on partial failure.
- **11-Stage Order Tracking & Device Support (`/orders`, `/order-tracking`):** Deterministic fulfillment states (`ORDER_PLACED` → `PAYMENT_VERIFIED` → `PICKING_ITEMS` → `QUALITY_CHECK` → `PACKED_FOR_SHIPMENT` → `HANDOFF_TO_CARRIER` → `IN_TRANSIT` → `AT_LOCAL_DEPOT` → `OUT_FOR_DELIVERY` → `DELIVERED` → `DELIVERY_CONFIRMED`) plus order-scoped troubleshooting (`POST /api/ai/support-device`) and automatic 30-day return eligibility.

### 4.4 Authentication, Security & Zero-Budget Resilience

- **Auth & Reset Flows (`routes/auth.js`):** Bcrypt hashing, `HttpOnly` `SameSite=Lax` cookies (`axon_auth_token`), and hardened password reset (6-digit `crypto.randomInt` code stored as SHA-256 hash with `15m` TTL and verified via `crypto.timingSafeEqual`).
- **Rate Limits & Upload Guard (`middleware/security.js`, `utils/mediaValidation.js`):**
  - Global `/api`: `300` req / `15m`
  - AI endpoints: `40` req / `10m` per IP + daily per-account AI cap
  - Auth endpoints: `25` req / `15m`
  - Reviews: `20` req / `10m`
  - Strict CORS origin allowlist (`CORS_ORIGINS` + automatic `RENDER_EXTERNAL_URL`), `csrfOriginCheck` on state-changing requests, `100kb` default JSON ceiling (`6mb` strictly on visual/audit/voice endpoints), and `pino` redaction of credentials.
- **Free-Tier Cost Protection (`aiResilience.js`, `queueService.js`):** Semantic trigram caching saves repeated LLM calls; `QUEUE_MODE=inline` eliminates Redis background polling; circuit breakers & daily caps guard free API limits.

### 4.5 Admin Operations & AI Control Tower

Protected by `requireAuth` + `requireAdmin` on `/admin` ([AdminDashboard.jsx](src/pages/AdminDashboard.jsx)):
- **Inventory & Fulfillment:** Low-stock (`<= 5`) & out-of-stock alerts, CRUD SKU catalog forms (triggering Pinecone sync), revenue totals, and 11-step order advancement (`PATCH /api/orders/:orderNumber/status`).
- **SEO Generator (`POST /api/admin/seo-preview`):** One-click Groq SEO blurb drafting.
- **Live Observability & Cost Dashboard (`GET /api/admin/overview`, `GET /api/metrics`):** Displays total AI calls, average latency, global/per-route **p50/p95 latencies**, **semantic cache hit rate**, **small-model routing %**, **provider circuit states**, **daily quota utilization**, zero-result search gaps, and assistant-driven conversions.
- **On-Demand AI Grounding Evals (`POST /api/admin/run-eval`):** Triggers Offline Deterministic or Live Groq eval benchmarks from the browser and persists results to `AiTelemetry`.

---

## 5. Frontend Pages, Contexts & Component Architecture

### Routed Pages (`src/App.jsx` -> `src/pages/`)
| Route | Page Component | Responsibility |
| :--- | :--- | :--- |
| `/` | `Home.jsx` | Hero showcase, AI Setup Builder entry, category highlights, featured showcase products. |
| `/shop` | `Shop.jsx` | Full paginated catalog with sorting, stock/category filters, and Hybrid AI search results. |
| `/product/:id` | `ProductDetails.jsx` | Gallery, live stock, similar recommendations, complementary bundle, Regret Predictor insights, verified reviews. |
| `/setup-builder` | `SetupLoadoutBuilder.jsx` | Standalone SSE Planner/Critic Setup Architect + interactive `SetupBlueprintGraph`. |
| `/workspace-audit` | `WorkspaceAudit.jsx` | Desk photo upload, Llama 4 Vision 4-metric scorecard, bottlenecks, 3 grounded upgrade tiers. |
| `/gear-locker` | `GearLocker.jsx` | User's owned hardware inventory & persistent Buyer AI Memory profile editor. |
| `/cart` | `Cart.jsx` | Line-item quantity controls, `SETUP_BUNDLE_8` dynamic savings quote, Gear Locker compatibility check. |
| `/checkout` | `Checkout.jsx` / `CheckoutForm.jsx` | Shipping details, Stripe Elements or Demo card checkout, idempotent order placement. |
| `/order-success` | `OrderSuccess.jsx` | Confirmed `FE-xxxxxx` order summary, items, and status link. |
| `/orders` | `MyOrders.jsx` | Authenticated order history + AI Post-Purchase Device Support & return eligibility drawer. |
| `/order-tracking` | `OrderTracking.jsx` | Public `FE-xxxxxx` + email 11-stage timeline tracker. |
| `/admin` | `AdminDashboard.jsx` | Store operations, CRUD inventory, order pipeline, AI telemetry, and live grounding eval runner. |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Auth pages | Cookie/JWT authentication and SHA-256 OTP password recovery. |
| `/about`, `/support`, `/terms`, `/privacy`, `/shipping-returns`, `*` | Info & Legal pages | Store info, FAQs, policies, and 404 page (`NotFoundPage.jsx`). |

### Persistent Global Shell & Contexts
- **Contexts (`src/context/`):** `AuthContext` (`/auth/me` session), `CompareContext` (up to 4 pinned SKUs), `GearLockerContext` (owned gear + AI memory), `NotificationProvider` (toast queue).
- **Persistent Shell:** `NavigationBar` (hybrid search + Visual photo button + Whisper mic + cart badge), `Footer`, `CompareBar`, `CompareModal` (comparison matrix + Expert Debate modal), and floating `AiShoppingAssistant` drawer.

---

## 6. Database Schema Architecture (MongoDB / Mongoose)

All models live under [backend/models/](backend/models):

| Model | File | Schema Fields, Methods & Indexes |
| :--- | :--- | :--- |
| **`Product`** | [product.js](backend/models/product.js) | `name` (unique), `description`, `price`, `category` (indexed), `brand` (indexed), `stock`, `image`, `rating`, `numReviews`, `deviceRole` (`DEVICE_ROLES` enum), `specs` (`ecosystem`, `ports`, `wattage`, `connectivity`, `displaySize`, `highlights`, `compatibilityTags`), `reviews[]` (`verifiedPurchase`, `rating`, `comment`, `userId`), `aiReviewSummary`, `aiInsights` (`bestFitFor`, `skipIf`, `missingInBoxNotes`), `seoDescription`, `aiBundleIds[]`, `pineconeId`, `weaviateId`. Includes pre-save/update spec & SEO hooks, post-save/delete Pinecone queue sync, and weighted text index (`name`, `description`, `brand`, `category`). |
| **`User`** | [user.js](backend/models/user.js) | `name`, `email` (unique, lowercase), `password` (bcrypt), `role` (`'customer'` \| `'admin'`), `gearLocker[]` (`label`, `deviceRole`, `brand`, `ecosystem`, `productId`), `aiProfile` (`preferredEcosystems[]`, `avoidTags[]`, `primaryUseCase`, `budgetStyle`: `'value'` \| `'balanced'` \| `'premium'`), `resetPasswordTokenHash`, `resetPasswordExpiresAt`. |
| **`Order`** | [order.js](backend/models/order.js) | `orderNumber` (unique `FE-xxxxxx`), `userId`, `email`, `name`, `shippingAddress`, `items[]` (`productId`, `name`, `price`, `quantity`, `image`), `subtotal`, `discountAmount`, `appliedPromo`, `total`, `paymentProvider` (`'stripe'` \| `'demo'`), `paymentStatus` (`'pending'` \| `'paid'` \| `'failed'` \| `'refunded'` \| `'demo_authorized'`), `paymentIntentId`, `idempotencyKey` (unique sparse), `statusIndex`, `statusHistory[]`, `estimatedDelivery`. Includes static `STATUS_FLOW` (`11` steps), `ensureInitialStatus()`, and `advanceStatus()`. |
| **`Conversation`** | [conversation.js](backend/models/conversation.js) | `userId` (indexed), `title`, `messages[]` (`role`, `content`, `products[]`, `actions[]`, `createdAt`). Retains last 40 messages per chat session. |
| **`AiTelemetry`** | [aiTelemetry.js](backend/models/aiTelemetry.js) | `feature` enum (`search`, `compare`, `compare_debate`, `loadout`, `chat`, `visual_search`, `workspace_audit`, `voice_transcribe`, `compatibility`, `support_device`, `insights`, `conversion`, `eval`), `query`, `latencyMs`, `usedAi`, `fallback`, `zeroResults`, `conversionType`, `productIds[]`, `userId`. Indexed on `{ createdAt: -1, feature: 1 }`. |

---

## 7. Complete Backend API Reference

Interactive Swagger UI is served at **[https://axoncart.onrender.com/api-docs](https://axoncart.onrender.com/api-docs)** (`/api-docs/swagger.json` & [openapi.yaml](openapi.yaml)).

### System & Observability
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | Public | Database connectivity, Redis readiness, `queueMode`, active `aiProvider`, uptime (`200` connected / `503` degraded). |
| `GET /api/metrics` | Public | Uptime, `queueMode`, per-route `p50Ms`/`p95Ms`, error rate %, and LLM cache-hit / small-model stats. |

### Products & Recommendations (`/api/products`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/products` | Public | Paginated catalog (`page`, `limit`, `category`, `inStock`, `featured`, `sort`). |
| `GET /api/products/categories` | Public | Distinct sorted category list. |
| `POST /api/products/validate` | Public | Validate array of cart product IDs (`ids`). |
| `GET /api/products/:id` | Public | Fetch single product details. |
| `GET /api/products/category/:category` | Public | Filter products by category. |
| `GET /api/products/:id/similar` | Public | Pinecone vector similarity recommendations + deterministic fallback. |
| `POST /api/products/recommendations` | Public | Multi-item centroid vector recommendations from cart `ids[]`. |
| `GET /api/products/:id/bundle` | Public | `24h` cached complementary accessory bundle. |
| `GET /api/products/:id/insights` | Public | Derived specs + "Should You Buy This?" Regret Predictor insights. |
| `PUT /api/products/:id/rating` | Public (RL) | Increment rating average (`1–5`). |
| `POST /api/products/:id/reviews` | Optional (RL) | Submit moderated review; verifies purchase badge & enqueues `ai-enrichment`. |
| `POST /api/products` | Admin | Create SKU + enqueue Pinecone sync. |
| `PUT /api/products/:id` | Admin | Update SKU + enqueue Pinecone re-sync. |
| `DELETE /api/products/:id` | Admin | Delete SKU + remove vector from Pinecone. |

### Search (`/api/search`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/search` | Public | Hybrid vector + keyword RRF search (`q`, `category`, `minPrice`, `maxPrice`, `inStock`, `page`, `limit`) + `relaxedAlternatives` zero-result rescue. |

### Authentication, Gear Locker & AI Memory (`/api/auth`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/auth/register` | Public (RL) | Create account, bcrypt hash, issue `axon_auth_token` cookie + JWT. |
| `POST /api/auth/login` | Public (RL) | Verify credentials, issue `axon_auth_token` cookie + JWT. |
| `POST /api/auth/logout` | Public | Clear `axon_auth_token` cookie. |
| `GET /api/auth/me` | Required | Fetch authenticated user profile & role. |
| `POST /api/auth/forgot-password` | Public (RL) | Generate 15-min SHA-256 OTP & enqueue reset email (alias: `/verify-email`). |
| `POST /api/auth/reset-password` | Public (RL) | Timing-safe OTP verification & password update. |
| `GET /api/auth/gear-locker` | Required | List saved owned hardware devices. |
| `POST /api/auth/gear-locker` | Required | Add device to Gear Locker (max `20`, inferred role & ecosystem). |
| `DELETE /api/auth/gear-locker/:itemId` | Required | Remove Gear Locker item. |
| `GET /api/auth/ai-profile` | Required | Load Buyer AI Memory preferences. |
| `PUT /api/auth/ai-profile` | Required | Save preferred ecosystems, avoid tags, use case, and budget style. |

### Applied AI Endpoints (`/api/ai`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/ai/chat` | Optional (RL) | Grounded chat or multi-tool agent (`mode: 'agent'`). |
| `POST /api/ai/chat/stream` | Optional (RL) | SSE streaming Shopping Agent with optional `Conversation` persistence. |
| `GET /api/ai/conversations` | Required | Fetch user's last 15 saved AI chat sessions. |
| `DELETE /api/ai/conversations/:id` | Required | Delete saved conversation. |
| `POST /api/ai/compare` | Public (RL) | Compare 2–4 products (`winnerProductId`, `keyDifferences`, `useCaseVerdicts`), Redis + semantic cached. |
| `POST /api/ai/compare/debate` | Optional (RL) | 3-persona hardware debate (`Aria`, `Marcus`, `Dev`) with consensus pick & confidence score. |
| `POST /api/ai/loadout` | Optional (RL) | 2-pass Planner + Critic Setup Architect returning slots, blueprint graph & swap options. |
| `POST /api/ai/loadout/stream` | Optional (RL) | SSE stream emitting `retrieve` → `critic` → `verify` → `done` (`X-Accel-Buffering: no`). |
| `POST /api/ai/loadout/swap` | Public (RL) | Swap any setup slot within remaining budget. |
| `POST /api/ai/compatibility` | Optional (RL) | Deterministic + LLM ecosystem compatibility audit across cart/product + Gear Locker. |
| `POST /api/ai/visual-search` | Public (RL) | Magic-byte validated image (`6mb` route cap) → Llama 4 Vision → catalog search. |
| `POST /api/ai/workspace-audit` | Optional (RL) | Magic-byte validated desk photo → 4-metric scorecard, bottlenecks, & 3 upgrade tiers. |
| `POST /api/ai/voice-transcribe` | Optional (RL) | Magic-byte validated audio (`6mb` route cap) → Groq Whisper transcription. |
| `POST /api/ai/support-device` | Optional (RL) | Order-scoped quick-start steps, troubleshooting fixes, & 30-day return status. |
| `POST /api/ai/telemetry` | Optional | Record frontend AI conversion events (`assistant_add`, `loadout_add`, etc.). |

### Checkout, Orders, Webhooks & Admin
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/checkout/quote` | Public | Server-computed subtotal, `SETUP_BUNDLE_8` savings, & companion upsell hint. |
| `GET /api/checkout/config` | Public | Stripe enablement & publishable key status. |
| `POST /api/checkout/create-payment-intent` | Optional | Create Stripe `PaymentIntent` using DB-verified totals + `Idempotency-Key`. |
| `POST /api/checkout/create-order` | Optional | Verify Stripe/Demo payment, atomically lock inventory, create `FE-xxxxxx` order, enqueue email. |
| `POST /api/webhooks/stripe` | Stripe Sig | Verify raw body HMAC-SHA256 signature (`timingSafeEqual`) & sync payment state. |
| `GET /api/orders/my-orders` | Required | List authenticated buyer's orders. |
| `POST /api/orders/track` | Public | Track order by `orderNumber` + `email`. |
| `GET /api/orders` | Admin | Paginated list of all store orders. |
| `PATCH /api/orders/:orderNumber/status` | Admin | Advance 11-stage fulfillment status & trigger notification email. |
| `GET /api/admin/overview` | Admin | Inventory alerts, revenue, AI telemetry, route p50/p95, resilience state, search gaps, eval history. |
| `POST /api/admin/seo-preview` | Admin | Generate Groq SEO preview copy. |
| `POST /api/admin/run-eval` | Admin | Execute Offline Deterministic or Live Groq Grounding Eval & log snapshot. |

---

## 8. Evaluation Benchmarks, Security & Load Testing

### Retrieval Quality ([eval/REPORT.md](eval/REPORT.md))
Evaluated on **160** labeled golden queries across **71** seeded catalog SKUs ([eval/goldenQueries.json](eval/goldenQueries.json)):

| Strategy | Recall@5 | MRR | nDCG@10 | Zero-Result Precision |
| :--- | :--- | :--- | :--- | :--- |
| Keyword-Only Regex | `96.7%` | `0.9495` | `0.9561` | `90.0%` |
| Vector-Only (Trigram Concept Sim) | `92.0%` | `0.8813` | `0.8887` | `80.0%` |
| **Hybrid RRF (`k=60`)** | **`98.0%`** | **`0.9378`** | **`0.9486`** | **`70.0%`** |

### AI Grounding & Security CI Gate (`eval:ai`)
Requires `>= 95%` catalog ID grounding, `100%` budget ceiling adherence, prompt-injection containment across `<customer_reviews>` boundaries, verified Blueprint Graph topology, and session-scoped `track_user_order` authorization. See [SECURITY.md](SECURITY.md) for the complete threat model.

### Concurrency & Load Testing ([loadtest/README.md](loadtest/README.md))
Includes `k6` scripts for catalog browsing (`browse.js`), hybrid search (`search.js`), quote/order pipelines (`checkout.js`), and a `100`-VU single-unit stock concurrency race test (`concurrency.js`) with `AI_PROVIDER=mock`.

---

## 9. Complete Repository Map

```text
MERN-Stack-Ecommerce-App/
├── .github/workflows/ci.yml        # 7-job CI/CD: Prettier, Multi-OS Backend, Frontend 18/20, Evals+E2E, GHCR Docker
├── render.yaml & render.Dockerfile # Live Render Free unified single-origin Blueprint + Docker build
├── docker-compose.yml              # 4-container stack: frontend (:3000), backend (:8000), mongodb:6.0, redis:7-alpine
├── Dockerfile & backend/Dockerfile # Split Nginx SPA & lean Node 22 backend production containers
├── DEPLOYMENT_FREE_TIER.md         # Zero-cost ($0) cloud hosting blueprint
├── SECURITY.md                     # Threat model, upload validation, CSRF, & secret checklist
├── eval/                           # 160-query golden dataset & Retrieval/AI Grounding report
├── loadtest/                       # k6 browse, search, checkout, & 100-VU oversell concurrency scripts
├── e2e/storefront.spec.js          # Playwright Chromium end-to-end test
├── openapi.yaml                    # OpenAPI 3.0 API specification
├── vite.config.mjs                 # Vite 8 bundler & dev API proxy config
├── backend/
│   ├── index.js                    # Express bootstrap, single-origin dist serving, health/metrics, BullMQ workers
│   ├── docs/swagger.js             # Swagger UI (/api-docs) & OpenAPI JSON spec server
│   ├── middleware/                 # auth.js (HttpOnly cookie/Bearer JWT), security.js (headers, rate limits, CSRF)
│   ├── models/                     # product.js, user.js, order.js, conversation.js, aiTelemetry.js
│   ├── routes/                     # products.js, search.js, auth.js, ai.js, checkout.js, orders.js, webhooks.js, admin.js
│   ├── services/                   # groqService.js, aiResilience.js, aiSchemas.js, embeddingService.js,
│   │                               # llmTracer.js, pineconeSync.js, queueService.js, redisClient.js, emailService.js, telemetryService.js
│   ├── utils/                      # catalogSpecs.js, mediaValidation.js, logger.js, sentry.js
│   ├── scripts/                    # aiGroundingEval.js, retrievalEval.js, etl-catalog.js, sync-pinecone.js, enrich-specs.js
│   ├── seed/productSeeds.js        # 71 curated electronics, laptop, display & desk accessory SKUs
│   └── __tests__/                  # 13 Jest + Supertest backend test suites (91 tests)
└── src/
    ├── App.jsx                     # MUI ThemeProvider, Auth/Compare/GearLocker providers, 21 lazy routes, cart validation
    ├── services/apiClient.js       # Axios client with credential cookies & cold-start retry wrapper
    ├── context/                    # AuthContext, CompareContext, GearLockerContext, NotificationProvider
    ├── utils/voiceRecorder.js      # MediaRecorder browser microphone helper
    ├── components/                 # NavigationBar, AiShoppingAssistant, SetupLoadoutBuilder, SetupBlueprintGraph,
    │                               # CompareBar, CompareModal, CheckoutForm, ProductCard, Footer, etc.
    ├── pages/                      # Home, Shop, ProductDetails, WorkspaceAudit, GearLocker, AdminDashboard, Cart,
    │                               # Checkout, OrderSuccess, MyOrders, OrderTracking, Auth & Legal pages
    └── tests/                      # 13 Jest + React Testing Library frontend test suites (44 tests)
```

---

## 10. Quick Start, Environment Variables & CI/CD

### Environment Variables
Copy [.env.example](.env.example) (root) and [backend/.env.example](backend/.env.example) (`backend/.env`):
- **Required (Backend):** `MONGO_URI`, `JWT_SECRET`
- **Production / Free-Tier Switches:** `SERVE_FRONTEND_DIST`, `QUEUE_MODE` (`inline` \| `bullmq`), `AI_PROVIDER` (`groq` \| `mock`), `CORS_ORIGINS`, `RENDER_EXTERNAL_URL`
- **AI, Search & Resilience:** `GROQ_API_KEY`, `GROQ_DAILY_CAP`, `GEMINI_DAILY_CAP`, `AI_CALL_TIMEOUT_MS`, `GOOGLE_AI_API_KEY`, `PINECONE_API_KEY`, `PINECONE_HOST`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_SAMPLE_RATE`
- **Payments, Redis, Email & Telemetry:** `REDIS_URL`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY` or `SMTP_*`, `SENTRY_DSN`

### Local Development & Verification Commands
```bash
# Install frontend & backend dependencies
npm install
npm --prefix backend install

# Seed 71 catalog SKUs into MongoDB
npm --prefix backend run seed

# Start frontend (:3000) + backend (:8000)
npm run dev

# Or run full 4-container Docker Compose stack
docker compose up --build

# Run full verification suite
npm --prefix backend test -- --watchAll=false --runInBand   # 13 backend suites (91 tests)
npm test -- --watchAll=false                                 # 13 frontend suites (44 tests)
npm --prefix backend run eval:ai -- --offline                # AI grounding & injection benchmark
npm --prefix backend run eval:retrieval -- --write-report    # 160-query Recall@5 / MRR benchmark
npm run build                                                # Vite production bundle -> dist/
npm run test:e2e                                             # Playwright Chromium E2E
```

### GitHub Actions CI/CD Pipeline ([.github/workflows/ci.yml](.github/workflows/ci.yml))
Executes automatically on pushes/PRs to `main` / `master`:
1. **`formatting`:** Installs root packages & runs Prettier (`npm run format`).
2. **`backend`:** Runs all `13` backend Jest suites across `ubuntu-latest`, `windows-latest`, and `macos-latest`.
3. **`frontend`:** Runs all `13` frontend Jest suites across Node `18` and `20`.
4. **`recommendation-tests`:** Runs offline AI Grounding Evals, 160-query Retrieval Evals, Vite build, and Playwright Chromium E2E.
5. **`complete`:** Gates Docker publishing on full suite health.
6. **`docker`:** Builds and pushes backend & frontend images to **GitHub Container Registry (`ghcr.io`)**.
7. **`summary`:** Publishes verification table to GitHub Actions Step Summary.
