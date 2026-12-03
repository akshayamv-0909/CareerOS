# Stage 1: Build client & server
FROM node:22-alpine AS builder
WORKDIR /app

COPY shared ./shared
COPY client/package*.json ./client/
COPY server/package*.json ./server/

RUN npm --prefix client install --no-audit --no-fund && \
    npm --prefix server install --no-audit --no-fund

COPY client ./client
COPY server ./server

# Public Firebase Web SDK build-time config (optional; empty enables Demo Auth fallback)
ARG VITE_FIREBASE_API_KEY=""
ARG VITE_FIREBASE_AUTH_DOMAIN=""
ARG VITE_FIREBASE_PROJECT_ID=""
ENV VITE_FIREBASE_API_KEY=${VITE_FIREBASE_API_KEY}
ENV VITE_FIREBASE_AUTH_DOMAIN=${VITE_FIREBASE_AUTH_DOMAIN}
ENV VITE_FIREBASE_PROJECT_ID=${VITE_FIREBASE_PROJECT_ID}

RUN npm --prefix client run build && npm --prefix server run build

# Stage 2: Minimal production runtime
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

COPY server/package*.json ./server/
RUN npm --prefix server install --omit=dev --no-audit --no-fund

COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

# Ensure non-root user can write ephemeral demo runtime file when Firestore is unconfigured
RUN mkdir -p /app/server/data /app/server/dist/data && chown -R node:node /app

USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/dist/server/src/index.js"]
