# syntax=docker/dockerfile:1
# Production image for the PROFIT Pig API: Node (NestJS) + Python (profit_analytics worker).
# Build context is the repository root, because the API needs workers/intelligence:
#   docker build -f apps/api/Dockerfile -t profit-pig-api .

FROM node:22-bookworm-slim AS build
# OpenSSL must match the runtime stage, or prisma downloads a different schema engine at startup.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/api
COPY apps/api/package.json apps/api/package-lock.json ./
COPY apps/api/prisma ./prisma
COPY apps/api/prisma.config.ts ./
# npm 10 crashes on install (arborist edgesOut), so use npm 11.
RUN npx -y npm@11 ci
COPY apps/api/ ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# Python analytics worker, called by the API as a subprocess.
COPY workers/intelligence /opt/intelligence
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir /opt/intelligence
ENV INTELLIGENCE_PYTHON=/opt/venv/bin/python

WORKDIR /app/apps/api
# Keep dev dependencies: prisma CLI and tsx run migrations and the seed at startup.
# Owned by the runtime user: prisma CLI checks that it can write to node_modules/@prisma/engines.
COPY --from=build --chown=node:node /app/apps/api ./
RUN chmod +x docker-entrypoint.sh && mkdir -p uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["./docker-entrypoint.sh"]
