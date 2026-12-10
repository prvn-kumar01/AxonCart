# Unified Single-Origin Render Free Build (React Vite SPA + Express Backend)

# --- 1) Build React Vite frontend ---
FROM node:22-alpine AS frontend-builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
RUN npm ci

COPY index.html vite.config.mjs ./
COPY public ./public
COPY src ./src
RUN npm run build

# --- 2) Install lean production dependencies for backend ---
FROM node:22-alpine AS backend-deps
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# --- 3) Final unified runtime image ---
FROM node:22-alpine
LABEL org.opencontainers.image.description="AxonCart: Agentic AI Commerce Platform — unified single-origin frontend + backend server."

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000
ENV SERVE_FRONTEND_DIST=true
ENV QUEUE_MODE=inline

COPY backend/ backend/
COPY --from=backend-deps /app/backend/node_modules /app/backend/node_modules
COPY --from=frontend-builder /app/dist /app/dist

WORKDIR /app/backend
EXPOSE 8000

CMD ["node", "index.js"]
