# AxonCart: Agentic AI Commerce Platform — Complete Project Documentation

> **MERN + Applied Agentic AI E-Commerce Platform** built with React 18, Vite, Material-UI, Node.js, Express, MongoDB, Redis/BullMQ, Pinecone Vector Search, Groq LLMs (Text, Llama 4 Vision, Whisper), and Gemini Embeddings.

---

## Table of Contents

1. [Project Overview & What Makes It Different](#1-project-overview--what-makes-it-different)
2. [Complete Technology Stack](#2-complete-technology-stack)
3. [System Architecture & Core Workflows](#3-system-architecture--core-workflows)
4. [Complete Feature Breakdown](#4-complete-feature-breakdown)
   - [4.1 Storefront, Search & Recommendations](#41-storefront-search--recommendations)
   - [4.2 Applied AI Capabilities](#42-applied-ai-capabilities)
   - [4.3 Cart, Dynamic Bundling, Checkout & Fulfillment](#43-cart-dynamic-bundling-checkout--fulfillment)
   - [4.4 Authentication, Security & Background Queues](#44-authentication-security--background-queues)
   - [4.5 Admin Console & AI Control Tower](#45-admin-console--ai-control-tower)
5. [Database Schema Architecture](#5-database-schema-architecture)
6. [Complete Backend API Reference](#6-complete-backend-api-reference)
7. [Repository File Structure](#7-repository-file-structure)
8. [Local Setup, Docker & CI/CD Pipeline](#8-local-setup-docker--cicd-pipeline)

---

## 1. Project Overview & What Makes It Different

**AxonCart: Agentic AI Commerce Platform** is a full-stack electronics e-commerce platform designed to eliminate hardware buyer uncertainty (compatibility mistakes, missing chargers/docks, spec overload) rather than serving as a basic CRUD storefront or single-prompt chatbot wrapper.

### Key Architectural Differentiators
| Capability | Typical E-Commerce / Basic Wrapper | AxonCart Implementation |
| :--- | :--- | :--- |
| **Product Grounding & Pricing** | Unconstrained LLM output; prices/IDs can hallucinate | Server-side catalog ID hydration, `zod` schema validation (`parseJsonWithZod`), live DB stock enforcement, and strict budget caps. |
| **Setup Assembly** | Single-shot recommendation | **2-Pass Planner → Critic → Refiner** SSE pipeline (`buildSetupLoadoutWithCritic`) + deterministic port/hub/display topology graph (`SetupBlueprintGraph`). |
| **Search & Discovery** | Basic regex/SQL `LIKE` queries | **Hybrid Vector + Keyword Search** using Gemini `gemini-embedding-001` (`768d`) + Pinecone fused via **Reciprocal Rank Fusion (RRF)** + Zero-Result Rescue (`relaxedAlternatives`). |
| **Multimodal Interaction** | Text input only | **Llama 4 Vision** (`meta-llama/llama-4-scout-17b-16e-instruct`) for Visual Gear Search & Desk Photo Audits + **Groq Whisper** (`whisper-large-v3-turbo`) voice capture. |
| **Decision Intelligence** | Static spec table | **Multi-Persona Expert Debate** (`Aria`, `Marcus`, `Dev`), **"Should You Buy This?" Regret Predictor**, and Gear Locker compatibility checks. |
| **Buyer Memory** | Stateless sessions | Persistent MongoDB **Gear Locker** (`user.gearLocker`) and **Buyer AI Memory** (`user.aiProfile`) + persisted conversation snapshots. |
| **Checkout & Concurrency** | Naive client-trusted totals | Server-computed totals + auto `SETUP_BUNDLE_8` discount (`8%`, max `$150`), Stripe PaymentIntents + HMAC webhook validation, atomic stock reservation with rollback, and `Idempotency-Key` deduplication. |
| **Quality & Hallucination Gate** | Manual prompt checks | Automated offline/live **AI Grounding Regression Eval** (`npm run eval:ai`) wired into GitHub Actions CI and the **Admin Control Tower**. |

---

## 2. Complete Technology Stack

### Frontend (`axoncart-frontend` v1.1.0)
- **Core & Routing:** React `18.3.1`, React DOM `18.3.1`, React Router DOM `6.23.1` (lazy-loaded code-split route pages).
- **UI & Visualization:** Material-UI (`@mui/material` `5.15.20`, `@mui/icons-material` `5.15.20`), `@emotion/react`, `@emotion/styled`, `react-material-ui-carousel`, `react-credit-cards-2`, `Poppins` typography.
- **State & Networking:** React Context API (`AuthContext`, `CompareContext`, `GearLockerContext`, `NotificationProvider`), `axios` `1.7.2` with cookie credentials (`withCredentials: true`) and retry backoff (`withRetry`), `lodash` (`debounce` search).
- **Payments & Telemetry:** `@stripe/react-stripe-js`, `@stripe/stripe-js`, `@sentry/react`, `web-vitals`.
- **Build Tooling:** Vite `8.4.2`, `@vitejs/plugin-react` `6.3.1` (dev server on port `3000` with `/api` proxy to port `8000`).

### Backend (`axoncart-backend` v1.1.1)
- **Server & Validation:** Node.js, Express `4.19.2`, `cors`, `cookie-parser`, `express-validator` `7.2.0`, `dotenv`.
- **Database, Caching & Queues:**
  - **MongoDB** via Mongoose `8.16.3` (primary operational store for products, users, orders, conversations, and telemetry).
  - **Redis** via `ioredis` `6.1.1` (caching embeddings & AI compare results, sliding-window API rate limits; automatic in-memory fallback when unconfigured).
  - **BullMQ** `6.7.13` (background worker queues for `emails`, `vector-sync`, and `ai-enrichment`; automatic inline fallback if Redis is absent).
- **Security & Auth:** `jsonwebtoken` `9.0.2`, `bcryptjs` `2.4.3`, `HttpOnly` cookie (`axon_auth_token`) + Bearer JWT auth, hardened security headers (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, production HSTS), tiered rate limiters.
- **Payments & Email:** Stripe REST API PaymentIntents & HMAC-SHA256 webhook signature verification (`crypto.timingSafeEqual`), Resend REST API with `nodemailer` SMTP fallback.
- **Logging, Monitoring & API Docs:** `pino` (with redaction of auth headers, cookies, passwords, tokens, and reset codes), `@sentry/node`, `swagger-jsdoc`, `swagger-ui-express`, `openapi.yaml`.

### AI, Multimodal & Retrieval Stack
- **Primary LLM & Speech Provider (`groq-sdk` `1.2.1`):**
  - `llama-3.1-8b-instant` (`FAST_MODEL`): SEO copy, review Pros/Cons summarization, Regret Predictor insights, Critic second-pass checks, compatibility explanation, post-purchase support.
  - `llama-3.3-70b-versatile` (`SMART_MODEL`): Multi-tool Shopping Agent (`search_catalog`, `build_loadout`, `compare_products`, `track_user_order`), side-by-side Compare Matrix, Setup Loadout Planner, Multi-Persona Expert Debate.
  - `meta-llama/llama-4-scout-17b-16e-instruct` (`VISION_MODEL`): Visual Gear Search & Workspace Desk Photo AI Audit.
  - `whisper-large-v3-turbo` (`WHISPER_MODEL`): Multilingual Speech-to-Text voice concierge & voice header search.
- **Fallback LLM & Embeddings (`@google/generative-ai` `0.24.1`):**
  - `gemini-2.0-flash` (`GEMINI_CHAT_MODEL`): Automatic chat/structured completion fallback when Groq is unavailable.
  - `models/gemini-embedding-001`: 768-dimensional L2-normalized semantic embeddings (`RETRIEVAL_DOCUMENT` and `RETRIEVAL_QUERY`).
- **Schema Validation:** `zod` `4.6.7` (`parseJsonWithZod` helper validating strict JSON structures).
- **Vector Stores:** Pinecone serverless index (primary sync/search via `pineconeClient.js` & `pineconeSync.js`), plus optional Weaviate (`weaviateClient.js`) and local FAISS (`faiss-node` / `backend/faiss_stores/`) utility scripts.

### Testing, Code Quality & Infrastructure
- **Automated Testing:** Jest + Supertest (12 backend suites), Jest + React Testing Library + `babel-jest` (13 frontend suites), Playwright (`e2e/storefront.spec.js` Chromium E2E).
- **Formatting & Tooling:** Prettier (`npm run format`), `.husky`, multi-stage Docker (`Dockerfile`, `backend/Dockerfile`, `nginx.conf`, `docker-compose.yml`), GitHub Actions CI/CD (`.github/workflows/ci.yml` pushing images to GHCR).

---

## 3. System Architecture & Core Workflows

### High-Level Architecture

```mermaid
flowchart LR
    User["Buyer / Admin Browser"] --> FE["React 18 + MUI SPA (Vite / Nginx)"]
    FE -->|"/api HTTP + SSE"| API["Express 4 REST & SSE API (:8000)"]

    subgraph CoreData ["Persistence, Cache & Queues"]
        API --> Mongo[("MongoDB 6 (Mongoose)")]
        API --> Redis[("Redis 7 (Cache & Rate Limits)")]
        API --> BullMQ["BullMQ Workers (emails, vector-sync, ai-enrichment)"]
        BullMQ --> Redis
    end

    subgraph AIStack ["Applied AI & Retrieval Layer"]
        API -->|"Text, Vision, Whisper"| Groq["Groq SDK (Llama 3.3 / 3.1 / 4 Scout / Whisper)"]
        API -->|"Embeddings & Fallback"| Gemini["Google Gemini API (embedding-001 / 2.0-flash)"]
        API --> Pinecone[("Pinecone Vector Index")]
    end

    subgraph ExtServices ["Payments & Transactional Email"]
        API --> Stripe["Stripe PaymentIntents & Webhooks"]
        API --> Mail["Resend API / SMTP (Nodemailer)"]
    end
```

### Streaming Critique & Checkout Data Flow

```mermaid
sequenceDiagram
    actor Buyer
    participant UI as "Setup Builder / Cart UI"
    participant API as "Express /api/ai & /api/checkout"
    participant LLM as "Groq Planner + Critic"
    participant Specs as "catalogSpecs & MongoDB"

    Buyer->>UI: Enter mission, budget, Gear Locker & AI Memory
    UI->>API: POST /api/ai/loadout/stream (SSE)
    API->>Specs: Fetch in-stock catalog & evaluate Gear Locker
    API-->>UI: step "retrieve" (candidate & owned gear scan)
    API->>LLM: Planner LLM selects slots <= budget (LoadoutPlanSchema)
    LLM-->>API: Draft slots
    API-->>UI: step "critic" (checking ports, wattage, hubs)
    API->>Specs: evaluateSetupConnections() + deterministic USB-C hub check
    API->>LLM: Fast Critic pass (LoadoutCritiqueSchema)
    API-->>UI: step "verify" + "done" (Blueprint Graph nodes/edges & slots)
    Buyer->>UI: Add Bundle to Cart & Checkout
    UI->>API: POST /api/checkout/quote (auto SETUP_BUNDLE_8 -8% up to $150)
    UI->>API: POST /api/checkout/create-order (Idempotency-Key + atomic stock lock)
    API-->>UI: 201 Created (FE-xxxxxx) + async confirmation email
```

---

## 4. Complete Feature Breakdown

### 4.1 Storefront, Search & Recommendations
- **Catalog Browsing (`/`, `/shop`, `/product/:id`):**
  - Paginated product catalog supporting category filters, in-stock filter, featured filter, and sorting (`priceLow`, `priceHigh`, `rating`, newest).
  - Pre-seeded electronics catalog (`71` items including computers, electronics, and `12` dedicated setup accessories/monitors such as GaN chargers, Thunderbolt 4 docks, USB-C hubs, 4K monitors, mechanical keyboards, mics, webcams, and stands in [productSeeds.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/seed/productSeeds.js)).
- **Hybrid Semantic + Keyword Search (`GET /api/search`):**
  - Embeds user queries with Gemini `models/gemini-embedding-001`, queries Pinecone vector similarity, runs parallel MongoDB escaped-regex matching across name/description/brand/category, and fuses both lists using **Reciprocal Rank Fusion** (`RRF_K = 60` via `fuseHybridResults`).
  - Applies price range, category, and stock filters seamlessly.
  - **Zero-Result Rescue:** When exact matches return empty, `findRelaxedAlternatives` widens price boundaries (±25%) and surfaces top-rated in-stock alternatives instead of a dead end.
- **Similar & Cart-Group Recommendations (`GET /api/products/:id/similar`, `POST /api/products/recommendations`):**
  - Single-product similarity via Pinecone ID lookup (with auto re-sync retry if missing) and cart-group recommendations via vector centroid averaging across selected items.
  - Automatic deterministic fallback scoring using category, brand, Jaccard token overlap on names/descriptions, and price affinity.

### 4.2 Applied AI Capabilities
All AI responses pass through input sanitization (`sanitizeText`) and strict runtime validation (`aiSchemas.js`), falling back cleanly to deterministic heuristics if API keys are missing or providers time out.

1. **Streaming Tool-Calling Shopping Concierge (`AiShoppingAssistant.jsx`, `POST /api/ai/chat/stream` & `/api/ai/chat`):**
   - Floating assistant drawer with **Voice** and **Visual Photo** upload controls, inline product cards, one-click add-to-cart, comparison snapshots, bundle shortcuts, and authenticated chat history (`Conversation` model, `GET/DELETE /api/ai/conversations`).
   - Invokes up to 4 grounded Groq tools in a multi-turn loop: `search_catalog`, `build_loadout`, `compare_products`, and `track_user_order`.
2. **Setup Loadout Architect + Hardware Blueprint Graph (`SetupLoadoutBuilder.jsx`, `SetupBlueprintGraph.jsx`):**
   - Streams Planner → Critic → Refiner steps over SSE (`POST /api/ai/loadout/stream`, automatic JSON fallback to `POST /api/ai/loadout`).
   - Deterministic `evaluateSetupConnections()` in [catalogSpecs.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/utils/catalogSpecs.js) maps hosts, displays, peripherals, audio, and power/hubs into interactive connection nodes & edges, flagging port bottlenecks or auto-adding a USB-C hub when budget headroom allows.
   - Supports per-slot live swaps (`POST /api/ai/loadout/swap`) for cheaper or upgraded in-stock alternatives within remaining budget.
3. **Workspace Desk Photo AI Audit (`/workspace-audit`, `WorkspaceAudit.jsx`, `POST /api/ai/workspace-audit`):**
   - Accepts desk photo uploads (PNG/JPEG/WebP up to 4MB base64) analyzed by `Llama 4 Scout` (`VISION_MODEL`).
   - Outputs 4 scored workspace health metrics (`ergonomics`, `chargingPower`, `audioFocus`, `cableReadiness`), concrete bottleneck callouts, and **3 grounded upgrade tiers** (`Essential Fix`, `Productivity Boost`, `Creator Dream`) with live cart totals and 1-click tier bundle cart additions.
4. **Visual Gear Search (`NavigationBar.jsx`, `POST /api/ai/visual-search`):**
   - Desktop and mobile search bars allow snapping/uploading a gadget photo; `analyzeGearImage` extracts `{ detectedDevice, category, brand, keywords, compatibilityNeeds }` and triggers catalog retrieval automatically.
5. **Multilingual Groq Whisper Voice Search & Concierge (`voiceRecorder.js`, `POST /api/ai/voice-transcribe`):**
   - Uses browser `MediaRecorder` (`WebM`/`WAV`/`MP3`/`OGG`/`M4A`, max 4.5MB) transcribed server-side via `whisper-large-v3-turbo` (`Groq.toFile` + `audio.transcriptions.create`) in both the global navbar search and AI assistant drawer.
6. **Smart Side-by-Side Comparison & Multi-Persona Expert Debate (`CompareBar.jsx`, `CompareModal.jsx`):**
   - Compare 2–4 products (`POST /api/ai/compare`, Redis-cached 15m) with goal-driven priority modes (`all`, `gaming`, `battery_travel`, `creator`, `value`), winner callouts, and use-case verdicts.
   - **Expert Debate Mode (`POST /api/ai/compare/debate`):** Simulates 3 distinct expert viewpoints grounded in product specs & user AI Memory: **Aria** (*Travel & Battery Minimalist*), **Marcus** (*Performance & Specs Engineer*), and **Dev** (*Value Accountant*), concluding with a Consensus Pick and confidence score.
7. **Product Regret Predictor, Review Intelligence & Compatibility Audit (`ProductDetails.jsx`, `Cart.jsx`):**
   - `GET /api/products/:id/insights`: Infers `deviceRole` & hardware `specs` and generates "Best Fit For", "Skip If", and "Missing in Box" notes (24h cached).
   - `GET /api/products/:id/bundle`: 24h cached complementary accessory bundle recommendations.
   - `POST /api/products/:id/reviews`: Moderates spam/promotional links (`checkReviewQuality`), verifies purchase history (`Order.exists`), updates ratings, and triggers `ai-enrichment` background queue to synthesize verified-buyer Pros/Cons (`aiReviewSummary`) and updated insights.
   - `POST /api/ai/compatibility`: Cross-checks cart + target product + Gear Locker items deterministically (`checkDeterministicCompatibility`) and explains ecosystem trade-offs via LLM.
8. **Gear Locker & Buyer AI Memory Profile (`/gear-locker`, `GearLocker.jsx`):**
   - Customers track hardware they already own (`GearLockerContext` synced via `/api/auth/gear-locker` or `localStorage('axonGearLocker')`) so Setup Builder avoids redundant purchases and flags ecosystem mismatches.
   - Persistent **Buyer AI Memory** (`preferredEcosystems`, `avoidTags`, `primaryUseCase`, `budgetStyle`) synced via `GET/PUT /api/auth/ai-profile` and `localStorage('axonAiProfile')`.

### 4.3 Cart, Dynamic Bundling, Checkout & Fulfillment
- **Persistent Validated Cart (`App.jsx`, `Cart.jsx`):**
  - Persisted in `localStorage('axonCart')` and re-validated on load against `POST /api/products/validate` to remove unavailable items cleanly.
- **Dynamic Margin-Protected Bundle Pricing (`POST /api/checkout/quote`):**
  - Automatically computes `SETUP_BUNDLE_8`: **8% discount (up to `$150` cap)** whenever cart items span `>= 2` distinct hardware roles (`deviceRole`) with subtotal `>= $100`.
  - When a cart has only 1 role, returns a `suggestedCompanion` item showing exact projected savings if paired.
- **Resilient Stripe & Demo Checkout (`CheckoutForm.jsx`, `checkout.js`, `webhooks.js`):**
  - **Dual Payment Support:** Detects Stripe availability via `GET /api/checkout/config`. Runs live Stripe Elements + `PaymentIntent` verification (`POST /api/checkout/create-payment-intent`) or Demo Payment Mode (client Luhn + expiry + CVC check, e.g. test card `4242 4242 4242 4242`).
  - **Atomic Order Creation (`POST /api/checkout/create-order`):**
    - Prevents duplicate charges/orders via `Idempotency-Key` header/body check and duplicate `paymentIntentId` check.
    - Recomputes all prices & bundle discounts strictly server-side from MongoDB.
    - Executes `reserveInventoryAtomically()` with compensating rollback (`releaseInventory()`) if any SKU runs out of stock mid-request.
    - Generates unique `FE-xxxxxx` order numbers, initializes fulfillment timeline, and enqueues async confirmation emails.
  - **Stripe Webhooks (`POST /api/webhooks/stripe`):** Verifies raw body HMAC-SHA256 signatures within a 300s replay window (`crypto.timingSafeEqual`) to handle `payment_intent.succeeded`, `payment_intent.payment_failed`, and `charge.refunded`.
- **11-Stage Order Tracking & Post-Purchase AI Support (`/orders`, `/order-tracking`, `MyOrders.jsx`):**
  - Deterministic status timeline from `ORDER_PLACED` → `PAYMENT_VERIFIED` → `PICKING_ITEMS` → `QUALITY_CHECK` → `PACKED_FOR_SHIPMENT` → `HANDOFF_TO_CARRIER` → `IN_TRANSIT` → `AT_LOCAL_DEPOT` → `OUT_FOR_DELIVERY` → `DELIVERED` → `DELIVERY_CONFIRMED`.
  - Verified customers can trigger `POST /api/ai/support-device` inside My Orders to get personalized quick-start setup steps, troubleshooting fixes, and automatic 30-day return eligibility status (`returnEligible`).

### 4.4 Authentication, Security & Background Queues
- **Auth & Password Reset (`routes/auth.js`, `middleware/auth.js`):**
  - Registration/Login with `bcryptjs` hashed passwords and JWTs stored in `HttpOnly`, `SameSite=Lax` cookies (`axon_auth_token`) + Bearer token fallback.
  - Hardened reset flow (`/forgot-password` → `/reset-password`): generates a cryptographically random 6-digit code (`crypto.randomInt`), stores its SHA-256 hash (`resetPasswordTokenHash`) with a 15-minute TTL, emails via Resend/SMTP, and validates using `crypto.timingSafeEqual`.
- **Rate Limiting & Payload Protection (`middleware/security.js`, `backend/index.js`):**
  - Global `/api` limit (`300` req / 15m), AI routes (`40` req / 10m), Auth routes (`25` req / 15m), Review submissions (`20` req / 10m) backed by Redis counters with automatic Map fallback.
  - Strict CORS origin allowlist (`CORS_ORIGINS`), `100kb` default JSON body limit (`6mb` scoped strictly to visual/audio routes), structured Pino logging with header/secret redaction, and optional Sentry error capture.
- **Queues & Workers (`queueService.js`):**
  - BullMQ workers on 3 queues (`emails`, `vector-sync`, `ai-enrichment`) with exponential retry backoff (`attempts: 3`) when `REDIS_URL` is configured, seamlessly executing inline when Redis is disabled.

### 4.5 Admin Console & AI Control Tower
Protected by `requireAuth` + `requireAdmin` (`/admin`, `AdminDashboard.jsx`):
- **Inventory & Order Fulfillment:** Monitor low-stock (`<= 5` units) & out-of-stock SKUs, create/update/delete catalog products (triggering Pinecone sync), view total revenue, and advance orders through the 11-stage status pipeline (`PATCH /api/orders/:orderNumber/status`).
- **SEO Copy Generator (`POST /api/admin/seo-preview`):** Generate live Groq SEO blurbs before saving products.
- **AI Analytics & Telemetry (`GET /api/admin/overview`):** Aggregates `AiTelemetry` for total AI calls, average latency (ms), fallback rate %, per-feature usage breakdown, top search queries, zero-result search gaps, and assistant-driven cart conversions.
- **AI Grounding & Hallucination Control Tower (`POST /api/admin/run-eval`):** Trigger on-demand **Deterministic Offline** or **Live Groq** evaluation benchmarks (`aiGroundingEval.js`) testing hybrid retrieval, compare winner grounding, Critic Blueprint nodes/budget lock, Debate persona IDs, and Workspace Audit tier IDs—displaying `zeroHallucinationRatePct`, `budgetCompliancePct`, and persisted eval history.

---

## 5. Database Schema Architecture

Defined across [backend/models/](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/models):

| Model | File | Key Fields & Indexes |
| :--- | :--- | :--- |
| **`Product`** | [product.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/models/product.js) | `name` (unique), `description`, `price`, `category` (indexed), `brand` (indexed), `stock`, `rating`, `numReviews`, `deviceRole` (enum via `DEVICE_ROLES`), `specs` (`ecosystem`, `ports`, `wattage`, `connectivity`, `displaySize`, `highlights`, `compatibilityTags`), `reviews[]` (with `verifiedPurchase`), `aiReviewSummary`, `aiInsights` (`bestFitFor`, `skipIf`, `missingInBoxNotes`), `seoDescription`, `aiBundleIds[]`, `pineconeId`, `weaviateId`. Includes pre/post hooks for specs derivation, SEO blurb generation, and Pinecone vector sync. Text index on `name`, `description`, `brand`, `category`. |
| **`User`** | [user.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/models/user.js) | `name`, `email` (unique, lowercase), `password` (bcrypt hash), `role` (`'customer'` \| `'admin'`), `gearLocker[]` (`label`, `deviceRole`, `brand`, `ecosystem`, `productId`), `aiProfile` (`preferredEcosystems[]`, `avoidTags[]`, `primaryUseCase`, `budgetStyle`: `'value'` \| `'balanced'` \| `'premium'`), `resetPasswordTokenHash`, `resetPasswordExpiresAt`. |
| **`Order`** | [order.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/models/order.js) | `orderNumber` (unique `FE-xxxxxx`), `userId`, `email`, `name`, `shippingAddress`, `items[]` (`productId`, `name`, `price`, `quantity`, `image`), `subtotal`, `discountAmount`, `appliedPromo`, `total`, `paymentProvider` (`'stripe'` \| `'demo'`), `paymentStatus` (`'pending'` \| `'paid'` \| `'failed'` \| `'refunded'` \| `'demo_authorized'`), `paymentIntentId`, `idempotencyKey` (unique sparse), `statusIndex`, `statusHistory[]`, `estimatedDelivery`. Includes `ensureInitialStatus()` and `advanceStatus()` methods. |
| **`Conversation`** | [conversation.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/models/conversation.js) | `userId` (indexed), `title`, `messages[]` (`role`, `content`, `products[]`, `actions[]`, `createdAt`). Stores last 40 turns per session. |
| **`AiTelemetry`** | [aiTelemetry.js](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/models/aiTelemetry.js) | `feature` enum (`search`, `compare`, `compare_debate`, `loadout`, `chat`, `visual_search`, `workspace_audit`, `voice_transcribe`, `compatibility`, `support_device`, `insights`, `conversion`, `eval`), `query`, `latencyMs`, `usedAi`, `fallback`, `zeroResults`, `conversionType`, `productIds[]`, `userId`. Indexed by `{ createdAt: -1, feature: 1 }`. |

---

## 6. Complete Backend API Reference

Interactive OpenAPI / Swagger UI is served at `/api-docs` (raw spec at `/api-docs/swagger.json` and [openapi.yaml](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/openapi.yaml)). Health checks live at `GET /api/health`.

### Products & Recommendations (`/api/products`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/products` | Public | List products (supports `page`, `limit`, `category`, `inStock`, `featured`, `sort`). |
| `GET /api/products/categories` | Public | Distinct sorted product categories. |
| `POST /api/products/validate` | Public | Validate array of cart product IDs (`ids`). |
| `GET /api/products/:id` | Public | Fetch single product details. |
| `GET /api/products/category/:category` | Public | Filter products by category. |
| `GET /api/products/:id/similar` | Public | Pinecone vector similarity recommendations + heuristic fallback. |
| `POST /api/products/recommendations` | Public | Multi-item centroid vector recommendations from `ids[]`. |
| `GET /api/products/:id/bundle` | Public | 24h cached AI complementary accessories bundle. |
| `GET /api/products/:id/insights` | Public | Derived specs + "Should You Buy This?" Regret Predictor insights. |
| `PUT /api/products/:id/rating` | Public (RL) | Increment rating average (1–5). |
| `POST /api/products/:id/reviews` | Optional (RL) | Submit moderated review; checks verified buyer badge & queues AI review summary enrichment. |
| `POST /api/products` | Admin | Create SKU + enqueue Pinecone sync. |
| `PUT /api/products/:id` | Admin | Update SKU fields + enqueue Pinecone re-sync. |
| `DELETE /api/products/:id` | Admin | Delete SKU + remove vector from Pinecone. |

### Search (`/api/search`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/search` | Public | Hybrid vector + keyword RRF search (`q`, `category`, `minPrice`, `maxPrice`, `inStock`, `page`, `limit`) with `relaxedAlternatives` zero-result rescue. |

### Authentication, Gear Locker & AI Memory (`/api/auth`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/auth/register` | Public (RL) | Register customer, hash password, issue `HttpOnly` cookie + JWT. |
| `POST /api/auth/login` | Public (RL) | Authenticate credentials, issue `HttpOnly` cookie + JWT. |
| `POST /api/auth/logout` | Public | Clear auth cookie. |
| `GET /api/auth/me` | Required | Return current authenticated user profile. |
| `POST /api/auth/forgot-password` | Public (RL) | Generate 15-min SHA-256 reset code & enqueue email (alias: `/verify-email`). |
| `POST /api/auth/reset-password` | Public (RL) | Timing-safe reset code verification & password update. |
| `GET /api/auth/gear-locker` | Required | List saved user hardware devices. |
| `POST /api/auth/gear-locker` | Required | Save device to Gear Locker (inferred role & ecosystem, max 20 items). |
| `DELETE /api/auth/gear-locker/:itemId` | Required | Remove Gear Locker device. |
| `GET /api/auth/ai-profile` | Required | Load persistent Buyer AI Memory preferences. |
| `PUT /api/auth/ai-profile` | Required | Update preferred ecosystems, avoid tags, use case, and budget style. |

### Applied AI Endpoints (`/api/ai`)
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/ai/chat` | Optional (RL) | Standard grounded chat or single-shot multi-tool agent (`mode: 'agent'`). |
| `POST /api/ai/chat/stream` | Optional (RL) | SSE streaming multi-tool Shopping Agent with optional MongoDB conversation persistence. |
| `GET /api/ai/conversations` | Required | Fetch user's last 15 saved AI chat sessions. |
| `DELETE /api/ai/conversations/:id` | Required | Delete saved conversation. |
| `POST /api/ai/compare` | Public (RL) | Compare 2–4 products (`winnerProductId`, `keyDifferences`, `useCaseVerdicts`, `valueVerdict`), Redis-cached. |
| `POST /api/ai/compare/debate` | Optional (RL) | 3-persona hardware debate (`Aria`, `Marcus`, `Dev`) with consensus pick & confidence score. |
| `POST /api/ai/loadout` | Optional (RL) | 2-pass Planner + Critic Setup Architect returning slots, blueprint graph, and swaps. |
| `POST /api/ai/loadout/stream` | Optional (RL) | SSE streaming version emitting `retrieve` → `critic` → `verify` → `done` events. |
| `POST /api/ai/loadout/swap` | Public (RL) | Swap a loadout slot to a cheaper or upgraded in-stock item within budget. |
| `POST /api/ai/compatibility` | Optional (RL) | Hardware & ecosystem compatibility check across cart/product IDs and Gear Locker. |
| `POST /api/ai/visual-search` | Public (RL) | `6mb` image upload → Llama 4 Vision identification → catalog retrieval. |
| `POST /api/ai/workspace-audit` | Optional (RL) | `6mb` desk photo upload → 4-metric scorecard, bottlenecks, & 3 upgrade tiers. |
| `POST /api/ai/voice-transcribe` | Optional (RL) | `6mb` audio upload (`WebM`/`WAV`/`MP3`/`OGG`/`M4A`) → Groq Whisper transcription. |
| `POST /api/ai/support-device` | Optional (RL) | Order-scoped quick-start guide, troubleshooting fixes, and 30-day return eligibility. |
| `POST /api/ai/telemetry` | Optional | Record frontend AI conversion telemetry (`assistant_add`, `loadout_add`, etc.). |

### Checkout, Orders, Webhooks & Admin
| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/checkout/quote` | Public | Compute authoritative subtotal, `SETUP_BUNDLE_8` savings, and companion upsell suggestion. |
| `GET /api/checkout/config` | Public | Return Stripe enablement status & publishable key. |
| `POST /api/checkout/create-payment-intent` | Optional | Create Stripe `PaymentIntent` from DB-verified totals (supports `Idempotency-Key`). |
| `POST /api/checkout/create-order` | Optional | Verify payment (Stripe or Demo), atomically reserve stock, persist order, enqueue confirmation email. |
| `POST /api/webhooks/stripe` | Webhook Sig | Verify `stripe-signature` HMAC-SHA256 & update order status (`paid`, `failed`, `refunded`). |
| `GET /api/orders/my-orders` | Required | List authenticated buyer's order history. |
| `POST /api/orders/track` | Public | Public order tracking via `FE-xxxxxx` order number + email match. |
| `GET /api/orders` | Admin | Paginated list of all store orders. |
| `PATCH /api/orders/:orderNumber/status` | Admin | Advance order fulfillment status & enqueue shipment email notification. |
| `GET /api/admin/overview` | Admin | Inventory alerts, revenue metrics, AI usage telemetry, search gaps, and eval history. |
| `POST /api/admin/seo-preview` | Admin | Generate Groq SEO preview copy for catalog management. |
| `POST /api/admin/run-eval` | Admin | Run Offline Deterministic or Live Groq AI Grounding Eval & log result to `AiTelemetry`. |

---

## 7. Repository File Structure

```text
MERN-Stack-Ecommerce-App/
├── .github/workflows/ci.yml        # Multi-stage CI/CD (Prettier, Backend multi-OS, Frontend 18/20, AI Eval + E2E, GHCR Docker)
├── docker-compose.yml              # 4-service stack: backend (:8000), frontend (:3000), mongodb:6.0, redis:7-alpine
├── Dockerfile                      # Frontend multi-stage Vite build -> nginx:alpine
├── nginx.conf                      # SPA fallback & API reverse proxy rules
├── vite.config.mjs                 # Vite bundler config (port 3000, /api proxy -> localhost:8000)
├── playwright.config.js            # Playwright E2E runner configuration
├── openapi.yaml                    # OpenAPI 3.0 specification
├── package.json                    # Frontend dependencies & workspace scripts
├── e2e/storefront.spec.js          # End-to-end Playwright storefront flow test
├── backend/
│   ├── Dockerfile                  # Lean Node 22 workspace backend container
│   ├── index.js                    # Express server, security middleware, health check, BullMQ worker bootstrap
│   ├── config/db.js                # MongoDB connection helper
│   ├── docs/swagger.js             # Swagger UI (/api-docs) & JSON spec generator
│   ├── middleware/
│   │   ├── auth.js                 # JWT cookie/Bearer verification, optionalAuth, requireAdmin
│   │   └── security.js             # Security headers & Redis-backed rate limiters
│   ├── models/                     # Mongoose schemas: product.js, user.js, order.js, conversation.js, aiTelemetry.js
│   ├── routes/                     # Route modules: products.js, search.js, auth.js, ai.js, checkout.js, orders.js, webhooks.js, admin.js
│   ├── services/
│   │   ├── groqService.js          # Groq LLM, Llama 4 Vision, Whisper, Gemini fallback, tool-calling agent & Critic-Refiner
│   │   ├── aiSchemas.js            # Zod validation schemas & JSON extractor
│   │   ├── embeddingService.js     # Gemini 768d embeddings + Redis/memory query cache
│   │   ├── pineconeSync.js         # Automatic MongoDB -> Pinecone vector upsert/delete
│   │   ├── queueService.js         # BullMQ queues with inline fallback
│   │   ├── redisClient.js          # ioredis wrapper for caching & rate limit counters
│   │   ├── emailService.js         # Resend REST API + Nodemailer SMTP + log fallback
│   │   └── telemetryService.js     # Safe non-blocking AI telemetry persistence
│   ├── utils/
│   │   ├── catalogSpecs.js         # Deterministic role inference, ecosystem tagging, port/hub Blueprint topology evaluator
│   │   ├── logger.js               # Pino structured logger with secret redaction
│   │   └── sentry.js               # Sentry error tracking wrapper
│   ├── scripts/
│   │   ├── aiGroundingEval.js      # Offline & live hallucination, budget, Blueprint, Debate & Audit benchmark
│   │   ├── enrich-specs.js         # Batch product spec enrichment
│   │   └── sync-*.js / build-faiss-index.js / weaviate-upsert.js  # Vector index management utilities
│   ├── seed/productSeeds.js        # 71 curated electronics, computer, display & accessory SKUs (idempotent seedDB)
│   └── __tests__/                  # 12 Jest + Supertest backend test suites (82 tests)
└── src/
    ├── App.jsx                     # MUI ThemeProvider, Auth/Compare/GearLocker contexts, lazy routes, cart sync
    ├── services/apiClient.js       # Axios client with retry logic & credential cookies
    ├── context/                    # AuthContext.jsx, CompareContext.jsx, GearLockerContext.jsx, NotificationProvider.jsx
    ├── utils/voiceRecorder.js      # MediaRecorder browser microphone capture helper
    ├── components/                 # NavigationBar, AiShoppingAssistant, SetupLoadoutBuilder, SetupBlueprintGraph,
    │                               # CompareBar, CompareModal, CheckoutForm, ProductCard, ProductListing, SearchResults, etc.
    ├── pages/                      # Home, Shop, ProductDetails, WorkspaceAudit, GearLocker, AdminDashboard,
    │                               # Cart, Checkout, OrderSuccess, MyOrders, OrderTracking, Login, Register, etc.
    └── tests/                      # 13 Jest + React Testing Library frontend test suites (44 tests)
```

---

## 8. Local Setup, Docker & CI/CD Pipeline

### Environment Variables
Copy [.env.example](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/.env.example) (root) and [backend/.env.example](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/backend/.env.example) (`backend/.env`):

- **Required (Backend):**
  - `MONGO_URI` (e.g., `mongodb://localhost:27017/Ecommerce-Products` or MongoDB Atlas URI)
  - `JWT_SECRET` (strong random secret for signing JWT cookies/tokens)
- **Recommended AI & Infrastructure:**
  - `GROQ_API_KEY`, `GROQ_MODEL` (`llama-3.1-8b-instant`), `GROQ_SMART_MODEL` (`llama-3.3-70b-versatile`)
  - `GOOGLE_AI_API_KEY` (Gemini `gemini-embedding-001` & LLM fallback)
  - `PINECONE_API_KEY`, `PINECONE_HOST`, `PINECONE_INDEX` (optional; falls back to MongoDB text/regex search)
  - `REDIS_URL` (optional; enables Redis rate limiting, caching, and BullMQ background workers)
  - `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` (optional; demo card mode active if omitted)
  - `RESEND_API_KEY` or `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS`, plus `SENTRY_DSN`
- **Frontend (`.env`):**
  - `REACT_APP_API_BASE_URL` (`http://localhost:8000/api`), `REACT_APP_API_USE_PROXY` (`true`), `REACT_APP_STRIPE_PUBLISHABLE_KEY`

### Running Locally & Verification Commands

```bash
# 1. Install dependencies (root + backend workspace)
npm install
npm --prefix backend install

# 2. Seed catalog data (requires running MongoDB)
npm --prefix backend run seed

# 3. Start both frontend (:3000) & backend (:8000) concurrently
npm run dev

# 4. Run via full Docker Compose stack (Frontend + Backend + MongoDB + Redis)
docker compose up --build
```

#### Test, Eval & Build Commands
- **Backend Tests (12 suites / 82 tests, mocked DB/AI under `NODE_ENV=test`):**
  `npm --prefix backend test -- --watchAll=false --runInBand`
- **Frontend Tests (13 suites / 44 tests):**
  `npm test -- --watchAll=false`
- **Offline AI Grounding & Hallucination Benchmark:**
  `npm --prefix backend run eval:ai -- --offline`
- **Production Frontend Build (`dist/`):**
  `npm run build`
- **Playwright Chromium E2E:**
  `npm run test:e2e`

### GitHub Actions CI/CD Pipeline ([ci.yml](file:///c:/Praveen/DS%20Projects/MERN-Stack-Ecommerce-App/.github/workflows/ci.yml))
Runs automatically on pushes/PRs to `main`/`master` across 7 coordinated jobs:
1. **`formatting`:** Installs root packages and enforces Prettier formatting (`npm run format`).
2. **`backend`:** Executes backend Jest tests across `[ubuntu-latest, windows-latest, macos-latest]` on Node 18.
3. **`frontend`:** Executes frontend React Testing Library suites across Node `[18, 20]`.
4. **`recommendation-tests`:** Runs offline AI Grounding Evals (`eval:ai -- --offline` + `aiGroundingEval.spec.js`), Vite production build (`npm run build`), and Playwright Chromium E2E (`npm run test:e2e`).
5. **`complete`:** Aggregates all test gates before container publishing.
6. **`docker`:** Builds and pushes multi-stage backend & frontend Docker images to **GitHub Container Registry (`ghcr.io`)**.
7. **`summary`:** Writes structured verification status to GitHub Actions Step Summary.
