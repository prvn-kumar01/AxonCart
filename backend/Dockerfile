# --- 1) Deps stage: install only backend production dependencies ---
FROM node:22-alpine AS deps

WORKDIR /app/backend

# Copy backend manifest & lockfile (keeps all deps local to /app/backend/node_modules)
COPY backend/package.json backend/package-lock.json ./

# Install ONLY production dependencies cleanly inside backend
RUN npm ci --omit=dev


# --- 2) Runtime stage ---
FROM node:22-alpine

# Provide a human-readable description for the image
LABEL org.opencontainers.image.description="AxonCart Backend – backend server for AxonCart: Agentic AI Commerce Platform."

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000

# Copy backend sources and production dependencies
COPY backend/ backend/
COPY --from=deps /app/backend/node_modules /app/backend/node_modules

# Run from backend folder
WORKDIR /app/backend

# Expose the port your app listens on
EXPOSE 8000

# Start your app
CMD ["node", "index.js"]
