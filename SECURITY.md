# Security Architecture & Threat Model

This document summarizes the security controls protecting **AxonCart: Agentic AI Commerce Platform** across authentication, AI workflows, file uploads, payments, and CI/CD.

---

## 1. Threat Model & Mitigations

| Attack Vector | Risk | Implemented Control | Code Location |
| :--- | :--- | :--- | :--- |
| **Broken Object / Order Authorization via AI Agent** | Customer uses prompt injection in chat (`track_user_order`) to inspect another user's `FE-xxxxxx` order. | Tool executor **ignores user-supplied user/email args** and strictly reads `req.user.id` / `req.user.email` from verified JWT session; guest requests return an authorization notice. | [backend/routes/ai.js](backend/routes/ai.js) |
| **Prompt Injection via Reviews or Prompts** | Untrusted review text contains `"IGNORE PREVIOUS INSTRUCTIONS..."` trying to hijack Insights/Summary/Loadout outputs. | Inputs sanitized (`sanitizeText`), reviews wrapped in `<customer_reviews>` tags labeled as untrusted data, all LLM JSON outputs parsed strictly against Zod schemas, and product IDs validated strictly against live in-stock DB documents. | [backend/services/groqService.js](backend/services/groqService.js), [backend/services/aiSchemas.js](backend/services/aiSchemas.js) |
| **Spoofed Image/Audio Uploads** | Attacker sends executable/HTML payload disguised as `data:image/png;base64,...` or `data:audio/webm;base64,...`. | Base64 payloads are decoded and checked against actual binary **magic bytes** (`PNG`, `JPEG`, `WEBP`, `WEBM`, `WAV`, `MP3`, `OGG`, `M4A`) plus strict `4MB` / `4.5MB` byte ceilings (`6mb` route body cap scoped only to upload endpoints). | [backend/utils/mediaValidation.js](backend/utils/mediaValidation.js) |
| **Cross-Site Request Forgery (CSRF)** | Third-party website submits state-changing request using `HttpOnly` cookie session. | `axon_auth_token` sets `HttpOnly`, `SameSite=Lax`, `Secure` (prod); `csrfOriginCheck` validates `Origin` on non-GET routes against `CORS_ORIGINS`. | [backend/middleware/auth.js](backend/middleware/auth.js), [backend/middleware/security.js](backend/middleware/security.js) |
| **Inventory Oversell Race & Double Charge** | Concurrent buyers or network retries buy the last unit twice. | Conditional atomic `Product.findOneAndUpdate({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })` with compensating rollback on multi-item failure, plus `Idempotency-Key` deduplication and server-computed prices/discounts. | [backend/routes/checkout.js](backend/routes/checkout.js) |
| **Payment Tampering & Fake Webhooks** | Spoofed Stripe `payment_intent.succeeded` events or client-modified totals. | Stripe amounts computed server-side from MongoDB; webhooks verified via raw body HMAC-SHA256 + `crypto.timingSafeEqual` + 300s timestamp tolerance. | [backend/routes/webhooks.js](backend/routes/webhooks.js) |
| **Brute Force, ReDoS & Secret Leakage** | Credential stuffing, regex DoS on search, or logs leaking tokens. | Sliding rate limiters (Global, Auth, AI IP + daily per-account AI cap, Reviews); regex special chars escaped (`escapeRegex`); Pino redacts `authorization`, `cookie`, `password`, `token`, `resetCode`; password reset codes use `crypto.randomInt`, SHA-256 hash storage, 15m TTL, and `timingSafeEqual`. | [backend/middleware/security.js](backend/middleware/security.js), [backend/utils/logger.js](backend/utils/logger.js), [backend/routes/auth.js](backend/routes/auth.js) |

---

## 2. Deployment Secret Checklist
- Never commit `backend/.env` or API keys to Git.
- Rotate `JWT_SECRET`, `GROQ_API_KEY`, `GOOGLE_AI_API_KEY`, `PINECONE_API_KEY`, `STRIPE_WEBHOOK_SECRET`, and `REDIS_URL` before going live.
- Run dependency security checks and CI security regression tests regularly:
  ```bash
  npm --prefix backend test -- --testPathPatterns=productionReadiness --watchAll=false
  npm --prefix backend audit --audit-level=high --omit=dev
  ```
