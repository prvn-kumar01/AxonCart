# Free-Tier Production Deployment Guide ($0 Cost Stack)

This guide deploys **AxonCart: Agentic AI Commerce Platform** on a zero-cost stack without credit-card trial traps, tuned specifically to work within free-tier quotas.

---

## Recommended $0 Architecture

| Layer | Provider (Free Tier) | Key Env Settings | Notes |
| :--- | :--- | :--- | :--- |
| **Backend API** | Render Free Web Service (`backend/Dockerfile`) | `PORT=8000`, `QUEUE_MODE=inline`, `SERVE_FRONTEND_DIST=false` (or `true` for single-origin) | Set `Health Check Path` to `/api/health`. Use UptimeRobot 5-min pings to prevent 15-min idle sleep. |
| **Frontend SPA** | Vercel Hobby **OR** Express single-origin (`SERVE_FRONTEND_DIST=true`) | Proxy `/api/:path*` → Render URL (if Vercel) so `HttpOnly` cookies stay same-origin | Express serving `../dist` directly is the simplest cookie + SSE streaming option on a single URL. |
| **Database** | MongoDB Atlas Free M0 | `MONGO_URI=mongodb+srv://...` | Store image URLs only (keep DB < 300MB). Run `npm --prefix backend run seed` once. |
| **Cache & Rate Limits** | Upstash Redis Free | `REDIS_URL=rediss://...`, **`QUEUE_MODE=inline`** | **Important:** Keep `QUEUE_MODE=inline` so BullMQ workers do NOT poll Redis and burn your free monthly command cap. |
| **Vector Search** | Pinecone Starter | `PINECONE_API_KEY`, `PINECONE_HOST`, `GOOGLE_AI_API_KEY` | Optional; automatically falls back to MongoDB regex search + RRF when omitted. |
| **LLM & Tracing** | Groq Free Tier + Langfuse Hobby | `GROQ_API_KEY`, `GROQ_DAILY_CAP=900`, `LANGFUSE_SAMPLE_RATE=0.25` | Semantic cache + 80% fast-model routing stretch free daily caps cleanly. |
| **Uptime & Errors** | UptimeRobot Free + Sentry Developer | `SENTRY_DSN=...` | Ping `/api/health` every 5 minutes. |

---

## Step-by-Step Checklist

1. **Provision MongoDB Atlas (M0 Free):** Create cluster + database user, allow Render egress IPs (`0.0.0.0/0` with strong password), set `MONGO_URI`, and seed SKUs (`npm --prefix backend run seed`).
2. **Provision Upstash Redis:** Copy the TLS `REDIS_URL` (`rediss://...`) and ensure **`QUEUE_MODE=inline`** is set on the backend service.
3. **Deploy Backend on Render:** Point Web Service at `backend/Dockerfile`, configure all secrets in Render Environment Variables, and verify `GET /api/health` returns `status: "ok"`, `queueMode: "inline"`, `redis: "connected"`.
4. **Verify SSE Streaming & Metrics:** Check `/setup-builder` SSE streaming (`X-Accel-Buffering: no` is pre-configured) and inspect live latency histograms at `GET /api/metrics` and `/admin`.
5. **Scale & Load Test Locally Only:** Never run high-VU `k6` load tests against free cloud tiers—run `docker compose up` locally with `AI_PROVIDER=mock` and execute scripts under `loadtest/`.
