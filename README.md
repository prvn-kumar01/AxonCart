# AxonCart: Agentic AI Commerce Platform

Welcome to **AxonCart: Agentic AI Commerce Platform** — a full-stack MERN + Applied Agentic AI e-commerce platform built with **React 18, Vite, Material-UI, Node.js, Express, MongoDB, Redis/BullMQ, Pinecone Vector Search, Google Gemini Embeddings, and Groq LLMs**.

Instead of operating as a basic CRUD storefront or unconstrained chatbot wrapper, AxonCart combines **2-pass Planner → Critic → Refiner setup engineering**, **Llama 4 Vision multimodal desk audits**, **Groq Whisper voice search**, **multi-persona expert product debates**, **server-authoritative Stripe/Demo checkout with atomic inventory locks**, and **CI-gated anti-hallucination benchmarks**.

> [!NOTE]
> **Live Production Deployment:** **[https://axoncart.onrender.com](https://axoncart.onrender.com)**  
> Quick links: [Storefront](https://axoncart.onrender.com) · [Setup Architect](https://axoncart.onrender.com/setup-builder) · [Desk Photo AI Audit](https://axoncart.onrender.com/workspace-audit) · [Gear Locker](https://axoncart.onrender.com/gear-locker) · [Swagger API Docs](https://axoncart.onrender.com/api-docs) · [Health Check](https://axoncart.onrender.com/api/health)  
> *(Hosted on Render Free Tier — the first request after 15 minutes of inactivity may take ~30–50 seconds for container cold start.)*

<p align="center">
  <a href="https://axoncart.onrender.com"><img src="https://img.shields.io/badge/Live%20Demo-axoncart.onrender.com-2874F0?logo=render&logoColor=white" alt="Live Demo" /></a>
  <a href="https://react.dev"><img src="https://img.shields.io/badge/React-18.x-61DAFB?logo=react&logoColor=white" alt="React" /></a>
  <a href="https://vitejs.dev/"><img src="https://img.shields.io/badge/Vite-8.x-646CFF?logo=vite&logoColor=white" alt="Vite" /></a>
  <a href="https://mui.com/"><img src="https://img.shields.io/badge/Material--UI-5.x-007FFF?logo=mui&logoColor=white" alt="MUI" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-22.x-339933?logo=node.js&logoColor=white" alt="Node.js" /></a>
  <a href="https://expressjs.com/"><img src="https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white" alt="Express" /></a>
  <a href="https://www.mongodb.com/"><img src="https://img.shields.io/badge/MongoDB-6.0-47A248?logo=mongodb&logoColor=white" alt="MongoDB" /></a>
  <a href="https://redis.io/"><img src="https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white" alt="Redis" /></a>
  <a href="https://console.groq.com/"><img src="https://img.shields.io/badge/Groq-Llama%20%26%20Whisper-F55036" alt="Groq" /></a>
  <a href="https://www.pinecone.io/"><img src="https://img.shields.io/badge/Pinecone-Vector%20Search-0F9D58" alt="Pinecone" /></a>
  <a href="https://zod.dev/"><img src="https://img.shields.io/badge/Zod-4.x-3E67B1" alt="Zod" /></a>
  <a href="https://stripe.com/"><img src="https://img.shields.io/badge/Stripe-Payments-635BFF?logo=stripe&logoColor=white" alt="Stripe" /></a>
  <a href="https://jestjs.io/"><img src="https://img.shields.io/badge/Jest-Unit%20%26%20API-C21325?logo=jest&logoColor=white" alt="Jest" /></a>
  <a href="https://playwright.dev/"><img src="https://img.shields.io/badge/Playwright-E2E-2EAD33?logo=playwright&logoColor=white" alt="Playwright" /></a>
  <a href="https://k6.io/"><img src="https://img.shields.io/badge/k6-Load%20Testing-7D64FF?logo=k6&logoColor=white" alt="k6" /></a>
  <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker" /></a>
  <a href="https://swagger.io/"><img src="https://img.shields.io/badge/Swagger-OpenAPI%203.0-85EA2D?logo=swagger&logoColor=black" alt="Swagger" /></a>
</p>

## Table of Contents

1. [Live Deployment & Documentation Hub](#documentation-hub)
2. [Applied AI & Storefront Features](#applied-ai--storefront-features)
3. [Complete Technology Stack](#complete-technology-stack)
4. [Quick Start (Local & Docker)](#quick-start-local--docker)
5. [Project Structure](#project-structure)
6. [Vector Search & Scale ETL](#vector-search--scale-etl)
7. [Testing, AI Evals & Load Testing](#testing-ai-evals--load-testing)
8. [API Documentation & CI/CD](#api-documentation--cicd)
9. [UI Gallery](#ui-gallery)
10. [License & Maintainer](#license--maintainer)

---

## Documentation Hub

| Guide | Purpose |
| :--- | :--- |
| **[Live App](https://axoncart.onrender.com)** | Unified single-origin Render production deployment (Vite SPA + Express SSE API + MongoDB Atlas) |
| **[PROJECT_DOCUMENTATION.md](PROJECT_DOCUMENTATION.md)** | Complete architecture, Mermaid workflows, AI resilience, database schemas, and full API reference |
| **[DEPLOYMENT_FREE_TIER.md](DEPLOYMENT_FREE_TIER.md)** | Zero-cost (`$0`) cloud deployment blueprint (Render + MongoDB Atlas M0 + Upstash Redis + Pinecone Starter + Langfuse) |
| **[SECURITY.md](SECURITY.md)** | Security controls: magic-byte upload checks, prompt-injection defense, CSRF origin guard, atomic checkout locking |
| **[eval/REPORT.md](eval/REPORT.md)** | Measured Recall@5, MRR, and nDCG@10 retrieval benchmark across 160 golden queries |
| **[loadtest/README.md](loadtest/README.md)** | `k6` load testing & 100-way oversell concurrency suite (`AI_PROVIDER=mock`) |

---

## Applied AI & Storefront Features

### Agentic & Multimodal AI Suite
- **Streaming Tool-Calling Shopping Concierge (`/api/ai/chat/stream`):**
  Multi-turn Groq agent invoking grounded catalog tools (`search_catalog`, `build_loadout`, `compare_products`, `track_user_order`) over Server-Sent Events (SSE), with optional MongoDB conversation history (`Conversation`).
- **2-Pass Planner → Critic → Refiner Setup Builder (`/setup-builder`):**
  Streams step-by-step setup planning over SSE (`/api/ai/loadout/stream`), validates port/wattage/USB-C hub bottlenecks via [catalogSpecs.js](backend/utils/catalogSpecs.js), renders an interactive **Hardware Blueprint Graph** ([SetupBlueprintGraph.jsx](src/components/SetupBlueprintGraph.jsx)), and allows budget-locked per-slot swaps.
- **Workspace Desk Photo AI Audit (`/workspace-audit`):**
  Upload a desk setup photo (`PNG`/`JPEG`/`WebP`, verified via binary magic bytes) to **Llama 4 Vision** (`meta-llama/llama-4-scout-17b-16e-instruct`) for a 4-metric workspace scorecard (`ergonomics`, `chargingPower`, `audioFocus`, `cableReadiness`), bottleneck diagnosis, and **3 catalog-grounded upgrade tiers** (`Essential Fix`, `Productivity Boost`, `Creator Dream`).
- **Visual Gear Search & Groq Whisper Voice Search (`NavigationBar.jsx` & Assistant):**
  Search live inventory by snapping a gadget photo (`POST /api/ai/visual-search`) or speaking naturally in multiple languages via browser `MediaRecorder` + **`whisper-large-v3-turbo`** (`POST /api/ai/voice-transcribe`).
- **Smart Side-by-Side Comparison & Multi-Persona Expert Debate (`CompareModal.jsx`):**
  Compare 2–4 products across goal-focused criteria (`gaming`, `battery_travel`, `creator`, `value`) or trigger **Run Expert Debate** (`POST /api/ai/compare/debate`) with 3 grounded personas (**Aria**, **Marcus**, **Dev**) and a consensus pick.
- **“Should You Buy This?” Regret Predictor & Compatibility Engine (`ProductDetails.jsx`, `Cart.jsx`):**
  Delivers `bestFitFor`, `skipIf`, and `missingInBoxNotes` insights, cross-checks cart selections against saved **Gear Locker** devices, and moderates customer reviews before generating verified-buyer Pros & Cons summaries asynchronously.
- **Gear Locker & Buyer AI Memory Profile (`/gear-locker`):**
  Saves existing hardware (`user.gearLocker`) and AI preferences (`preferredEcosystems`, `avoidTags`, `primaryUseCase`, `budgetStyle`) to personalize setup recommendations without buying duplicate roles.

### Commerce, Resilience & Admin Control Tower
- **Hybrid Semantic + Keyword RRF Search (`GET /api/search`):**
  Combines Gemini `gemini-embedding-001` Pinecone vectors with MongoDB regex matches via **Reciprocal Rank Fusion** (`RRF_K = 60`), backed by zero-result `relaxedAlternatives` rescue.
- **Dynamic Margin-Guarded Bundling & Atomic Checkout:**
  Computes server-authoritative totals and auto-unlocks **`SETUP_BUNDLE_8`** (`8%` off, capped at `$150`) when combining `>= 2` hardware roles over `$100`. Supports Stripe PaymentIntents + HMAC webhook verification or Demo card checkout (`4242 4242 4242 4242`), conditional atomic inventory decrements with rollback, and `Idempotency-Key` deduplication.
- **11-Stage Order Tracking & Post-Purchase Support (`/orders`, `/order-tracking`):**
  Deterministic fulfillment progression (`ORDER_PLACED` → `DELIVERY_CONFIRMED`) plus order-scoped AI setup troubleshooting and automatic 30-day return eligibility detection.
- **Admin Operations & AI Control Tower (`/admin`):**
  Tracks low-stock SKUs, order fulfillment, revenue, **p50/p95 route latency**, **semantic cache savings**, **fast-model routing %**, Langfuse tracing hooks, and on-demand **Offline/Live AI Grounding Evals**.

---

## Complete Technology Stack

- **Frontend (`axoncart-frontend`):** React 18, Vite 8, Material-UI 5, Emotion, React Router DOM 6, Axios, Stripe Elements, `react-credit-cards-2`, `@sentry/react`.
- **Backend (`axoncart-backend`):** Node.js 22, Express 4, MongoDB 6 + Mongoose 8, Redis 7 (`ioredis`) + BullMQ (with `QUEUE_MODE=inline` free-tier toggle), JWT (`HttpOnly` `axon_auth_token` cookies) + `bcryptjs`, Resend API / Nodemailer SMTP, Pino logger, Sentry, Swagger/OpenAPI.
- **AI & Retrieval:** `groq-sdk` (`llama-3.1-8b-instant`, `llama-3.3-70b-versatile`, `meta-llama/llama-4-scout-17b-16e-instruct`, `whisper-large-v3-turbo`), `@google/generative-ai` (`gemini-embedding-001` `768d` + `gemini-2.0-flash` fallback), Pinecone serverless index, `zod` schema validation, circuit breakers + daily quota routing + semantic cache ([aiResilience.js](backend/services/aiResilience.js)), optional Langfuse Hobby tracing ([llmTracer.js](backend/services/llmTracer.js)).
- **Quality & DevOps:** Jest + Supertest, React Testing Library, Playwright Chromium E2E, `k6`, Prettier, Docker / Docker Compose, GitHub Actions CI/CD pushing multi-stage images to GHCR.

---

## Quick Start (Local & Docker)

### Prerequisites
- Node.js `18+` (Node `22` used in Docker & AI eval CI)
- MongoDB `6.0+` (local or MongoDB Atlas Free M0)
- Optional: Docker Desktop, Redis `7+`, Groq / Google AI / Pinecone / Stripe keys

### Run Locally
```bash
# 1. Install root (frontend) & backend workspace dependencies
npm install
npm --prefix backend install

# 2. Configure environment files
cp .env.example .env
cp backend/.env.example backend/.env
# Set MONGO_URI, JWT_SECRET, and optional GROQ_API_KEY / GOOGLE_AI_API_KEY in backend/.env

# 3. Seed 71 curated hardware & setup accessory SKUs into MongoDB
npm --prefix backend run seed

# 4. Run frontend (http://localhost:3000) & backend API (http://localhost:8000) together
npm run dev
```

### Live Production Deploy (Render Blueprint)
Hosted live at **[https://axoncart.onrender.com](https://axoncart.onrender.com)** via unified single-origin [render.yaml](render.yaml) + [render.Dockerfile](render.Dockerfile) (`SERVE_FRONTEND_DIST=true`, `QUEUE_MODE=inline`). See [DEPLOYMENT_FREE_TIER.md](DEPLOYMENT_FREE_TIER.md) to deploy your own `$0` instance with MongoDB Atlas M0.

### Run via Docker Compose
```bash
docker compose up --build
```
Starts `frontend` (`:3000` via Nginx), `backend` (`:8000`), `mongodb:6.0` (`:27017`), and `redis:7-alpine` (`:6379`).

> [!TIP]
> When Stripe keys are omitted, checkout runs in **Demo Payment Mode**—use test card `4242 4242 4242 4242` with any future `MM/YY` and `CVC`.

---

## Project Structure

```text
MERN-Stack-Ecommerce-App/
├── .github/workflows/ci.yml        # 7-job CI/CD: Prettier, Multi-OS Backend, Frontend, Evals+E2E, GHCR Docker
├── docker-compose.yml              # Frontend + Backend + MongoDB 6 + Redis 7
├── Dockerfile & backend/Dockerfile # Multi-stage Vite/Nginx & lean Node 22 runtime images
├── eval/
│   ├── goldenQueries.json          # 160-query retrieval + negative benchmark set
│   └── REPORT.md                   # Generated Recall@5 / MRR / nDCG@10 report
├── loadtest/                       # k6 browse, search, checkout & 100-VU stock=1 concurrency suite
├── e2e/storefront.spec.js          # Playwright Chromium end-to-end user flow
├── backend/
│   ├── index.js                    # Express bootstrap, security headers, /api/health, /api/metrics, BullMQ workers
│   ├── models/                     # product.js, user.js, order.js, conversation.js, aiTelemetry.js
│   ├── routes/                     # products.js, search.js, auth.js, ai.js, checkout.js, orders.js, webhooks.js, admin.js
│   ├── services/                   # groqService.js, aiResilience.js, aiSchemas.js, embeddingService.js,
│   │                               # llmTracer.js, pineconeSync.js, queueService.js, redisClient.js, emailService.js
│   ├── utils/                      # catalogSpecs.js, mediaValidation.js, logger.js, sentry.js
│   ├── scripts/                    # aiGroundingEval.js, retrievalEval.js, etl-catalog.js, sync-pinecone.js
│   ├── seed/productSeeds.js        # 71 electronics, laptop, display & desk accessory SKUs
│   └── __tests__/                  # 13 Jest + Supertest suites (91 tests)
└── src/
    ├── App.jsx                     # Routes, MUI theme, Cart validation & Auth/Compare/GearLocker providers
    ├── components/                 # NavigationBar, AiShoppingAssistant, SetupLoadoutBuilder,
    │                               # SetupBlueprintGraph, CompareBar, CompareModal, CheckoutForm, Footer
    ├── pages/                      # Home, Shop, ProductDetails, WorkspaceAudit, GearLocker,
    │                               # AdminDashboard, Cart, Checkout, OrderSuccess, OrderTracking, MyOrders
    ├── utils/voiceRecorder.js      # MediaRecorder audio capture helper
    └── tests/                      # 13 Jest + React Testing Library suites (44 tests)
```

---

## Vector Search & Scale ETL

Hybrid retrieval pairs `models/gemini-embedding-001` (`768d`) vectors in **Pinecone** with MongoDB regex search via RRF, falling back automatically to deterministic heuristics when vector keys are omitted.

```bash
# Sync MongoDB catalog vectors into Pinecone
npm --prefix backend run sync-pinecone

# Generate or import scaled SKUs (e.g. 1,500 SKUs) & run batch embeddings with 429 backoff
npm --prefix backend run etl:catalog -- --generate=1500 --dry-run
```

---

## Testing, AI Evals & Load Testing

```bash
# Backend unit, security & concurrency tests (13 suites, 91 tests)
npm --prefix backend test -- --watchAll=false --runInBand

# Frontend component & Next-Gen AI tests (13 suites, 44 tests)
npm test -- --watchAll=false

# AI grounding & adversarial security evals (zero-hallucination & budget lock)
npm --prefix backend run eval:ai -- --offline

# 160-query retrieval benchmark (Keyword vs Vector vs Hybrid RRF)
npm --prefix backend run eval:retrieval -- --write-report

# Production bundle & Playwright Chromium E2E
npm run build
npm run test:e2e
```

---

## API Documentation & CI/CD

- **Live Swagger UI:** [https://axoncart.onrender.com/api-docs](https://axoncart.onrender.com/api-docs) · **Local Swagger UI:** `http://localhost:8000/api-docs` (`/api-docs/swagger.json`) and root [openapi.yaml](openapi.yaml)
- **GitHub Actions ([ci.yml](.github/workflows/ci.yml)):** Automatically runs formatting, multi-OS backend tests (`ubuntu`, `windows`, `macos`), Node 18/20 frontend tests, offline AI grounding + 160-query retrieval evals, Playwright E2E, and builds/pushes Docker images to `ghcr.io` on pushes to `main`/`master`.

---

## UI Gallery

<details>
<summary>Expand Storefront & Docs Screenshots</summary>

### Home Page
<p align="center"><img src="docs/home-ui.png" alt="AxonCart Homepage" width="100%"/></p>

### Recommended Products
<p align="center"><img src="docs/recommended-products-ui.png" alt="AxonCart Recommended Products" width="100%"/></p>

### Full Product List & Search
<p align="center"><img src="docs/products-ui.png" alt="AxonCart Products List" width="100%"/></p>
<p align="center"><img src="docs/search-results-ui.png" alt="AxonCart Search Results" width="100%"/></p>

### Product Details, Cart & Checkout
<p align="center"><img src="docs/product-details-ui.png" alt="AxonCart Product Details Page" width="100%"/></p>
<p align="center"><img src="docs/cart-ui.png" alt="AxonCart Cart Page" width="100%"/></p>
<p align="center"><img src="docs/checkout-ui.png" alt="AxonCart Checkout Page" width="100%"/></p>

### Order Confirmation, Tracking & Support
<p align="center"><img src="docs/order-ui.png" alt="AxonCart Order Success Page" width="100%"/></p>
<p align="center"><img src="docs/order-tracking-ui.png" alt="AxonCart Order Tracking Page" width="100%"/></p>
<p align="center"><img src="docs/support-ui.png" alt="AxonCart Support Page" width="100%"/></p>
<p align="center"><img src="docs/about-ui.png" alt="AxonCart About Page" width="100%"/></p>
<p align="center"><img src="docs/shipping-ui.png" alt="AxonCart Shipping & Returns Page" width="100%"/></p>

### Auth, Legal, Swagger & CI/CD
<p align="center"><img src="docs/login-ui.png" alt="AxonCart Login Page" width="100%"/></p>
<p align="center"><img src="docs/register-ui.png" alt="AxonCart Register Page" width="100%"/></p>
<p align="center"><img src="docs/forgot-password-ui.png" alt="AxonCart Forgot Password Page" width="100%"/></p>
<p align="center"><img src="docs/reset-password-ui.png" alt="AxonCart Reset Password Page" width="100%"/></p>
<p align="center"><img src="docs/terms-ui.png" alt="AxonCart Terms of Service Page" width="100%"/></p>
<p align="center"><img src="docs/privacy-ui.png" alt="AxonCart Privacy Policy Page" width="100%"/></p>
<p align="center"><img src="docs/swagger-ui.png" alt="AxonCart Swagger API Docs" width="100%"/></p>
<p align="center"><img src="docs/github-actions.png" alt="AxonCart GitHub Actions Workflow" width="100%"/></p>
<p align="center"><img src="docs/footer.png" alt="AxonCart Footer" width="100%"/></p>

</details>

---

## License & Maintainer

- **License:** [MIT License](LICENSE)
- **Maintainer:** **Praveen Kumar** — [prvn-kumar01](https://github.com/prvn-kumar01)
- **Support Email:** [support@axoncart.io](mailto:support@axoncart.io)
