# Free-Tier Production Deployment Guide ($0 Cost Stack)

This guide deploys **AxonCart: Agentic AI Commerce Platform** live on a zero-cost stack without credit-card trial traps, tuned specifically to work within free-tier quotas.

---

## Option 1: Single-Origin Render Blueprint (Easiest Live Deploy)

Render hosts **both** the compiled React Vite SPA (`dist/`) and Express backend (`backend/index.js` with `SERVE_FRONTEND_DIST=true`) on **one public HTTPS URL**, keeping `HttpOnly` auth cookies (`axon_auth_token`) and SSE streams (`X-Accel-Buffering: no`) completely same-origin.

### Step-by-Step Deployment

1. **Create Free MongoDB Atlas M0 Database:**
   - Sign in to [MongoDB Atlas](https://www.mongodb.com/atlas) → Create a free **M0** cluster.
   - Create a database user with username & strong password.
   - Under **Network Access**, allow `0.0.0.0/0` (required for Render dynamic free egress IPs).
   - Copy your connection string (`mongodb+srv://<user>:<password>@cluster.../Ecommerce-Products?retryWrites=true&w=majority`).
2. **Create Free Groq API Key (Recommended for Live AI):**
   - Generate a free key from [Groq Console](https://console.groq.com/) (app falls back cleanly to deterministic recommendations if omitted).
3. **Deploy on Render Using `render.yaml` Blueprint:**
   - Sign in to [Render Dashboard](https://dashboard.render.com/) with GitHub.
   - Click **New + → Blueprint** and select this repository.
   - Render detects [render.yaml](render.yaml) and builds [render.Dockerfile](render.Dockerfile) (`plan: free`, `healthCheckPath: /api/health`).
   - Paste **`MONGO_URI`** and **`GROQ_API_KEY`** when prompted (`JWT_SECRET` is auto-generated securely!).
4. **Verify Live URL & Keep Awake (`$0`):**
   - Once Render reports `Live`, open `https://<your-service>.onrender.com` (first boot auto-seeds the 71 catalog SKUs unless `SKIP_SEED_ON_START=true`).
   - Verify `/api/health`, `/api-docs`, `/setup-builder` SSE streaming, and `/workspace-audit`.
   - Optional: Add a free 5-minute monitor on `https://<your-service>.onrender.com/api/health` at [UptimeRobot](https://uptimerobot.com/) so Render does not sleep after 15 minutes of inactivity.

---

## Option 2: Split Stack + Optional Free Upgrades

| Layer | Provider (Free Tier) | Key Env Settings | Notes |
| :--- | :--- | :--- | :--- |
| **Backend API** | Render Free (`backend/Dockerfile`) | `PORT=8000`, `QUEUE_MODE=inline` | Health Check Path: `/api/health`. |
| **Frontend SPA** | Vercel Hobby | Rewrite `/api/:path*` → Render URL | Rewrite required so `HttpOnly` cookies stay same-origin. |
| **Database** | MongoDB Atlas Free M0 | `MONGO_URI=mongodb+srv://...` | Store image URLs only (keep DB < 300MB). |
| **Cache & Rate Limits** | Upstash Redis Free | `REDIS_URL=rediss://...`, **`QUEUE_MODE=inline`** | **Important:** Keep `QUEUE_MODE=inline` so BullMQ workers do NOT poll Redis and burn your free monthly command cap. |
| **Vector Search** | Pinecone Starter | `PINECONE_API_KEY`, `PINECONE_HOST`, `GOOGLE_AI_API_KEY` | Optional; falls back cleanly to MongoDB keyword regex search. |
| **LLM Tracing & Errors** | Langfuse Hobby + Sentry | `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `SENTRY_DSN` | Set `LANGFUSE_SAMPLE_RATE=0.25` to conserve free tracing units. |

> [!IMPORTANT]
> **Load Testing Rule:** Never run high-VU `k6` load tests against free cloud tiers—run `docker compose up` locally with `AI_PROVIDER=mock` and execute scripts under `loadtest/`.
