# --- 1) Deps stage: install only backend workspace using the ROOT lockfile ---
FROM node:22-alpine AS deps

WORKDIR /app

# Copy root manifests (workspaces + lock live at repo root)
COPY package.json package-lock.json ./

# Copy backend manifest so npm can resolve that workspace
COPY backend/package.json backend/package.json

# Install ONLY the backend workspace using the root lockfile
# (omit devDependencies for a lean runtime)
RUN npm ci -w backend --include-workspace-root=false --omit=dev


# --- 2) Runtime stage ---
FROM node:22-alpine

# Provide a human-readable description for the image
LABEL org.opencontainers.image.description="Nexus Electronics Backend – a backend server for Nexus Electronics, a MERN-stack e-commerce website."

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8000

# Bring in hoisted node_modules (contains backend deps)
COPY --from=deps /app/node_modules /app/node_modules

# Copy backend sources
COPY backend/ backend/

# Run from backend folder
WORKDIR /app/backend

# Expose the port your app listens on
EXPOSE 8000

# Start your app
CMD ["node", "index.js"]
