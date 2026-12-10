# 1) Build stage — compile the React app
FROM node:22-alpine AS builder

LABEL org.opencontainers.image.description="AxonCart: Agentic AI Commerce Platform frontend – a React SPA built with Material-UI, React-Router, Stripe integration and AI agents."

WORKDIR /app

# Install deps
COPY . .
RUN npm ci

# Copy sources and build
COPY public ./public

COPY src    ./src

RUN npm run build

# 2) Production stage — serve static build via nginx
FROM nginx:alpine

# Provide a human-readable description for the image
LABEL org.opencontainers.image.description="AxonCart Frontend – a React SPA built with Material-UI, React-Router, Stripe integration and AI agents."

WORKDIR /usr/share/nginx/html

# Remove default content, then copy in our Vite build
RUN rm -rf ./*
COPY --from=builder /app/dist ./
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
