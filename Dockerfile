# syntax=docker/dockerfile:1
#
# Multi-stage build for TaxDocHub (Next.js 16 + better-sqlite3) on Fly.io.
#
# Bookworm-slim (Debian, glibc) chosen over Alpine (musl) because
# better-sqlite3's prebuilt binaries target glibc — Alpine would force a
# rebuild on every image build (~2-3 min slower).

ARG NODE_VERSION=22.14.0
ARG PNPM_VERSION=10

# ─────────────────────────────── base ────────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/root/.local/share/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true
RUN npm install -g pnpm@${PNPM_VERSION}

# ─────────────────────────────── deps ────────────────────────────────────────
# Builds better-sqlite3's native binding. Needs python + make + g++.
FROM base AS deps
RUN apt-get update -y \
    && apt-get install -y --no-install-recommends \
       python3 make g++ ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ─────────────────────────────── build ───────────────────────────────────────
FROM base AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_* needs to be available at build time (inlined into client bundle).
# Fly: pass via --build-arg or set in fly.toml [build.args] if you have a fixed URL.
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
RUN SESSION_SECRET=build_time_dummy_secret_at_least_32_characters_long pnpm build

# ─────────────────────────────── runtime ─────────────────────────────────────
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME=0.0.0.0

# Run as non-root (Next.js standalone server doesn't need root)
RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

WORKDIR /app

# Next.js standalone output contains a minimal server + traced deps.
# better-sqlite3's compiled .node is picked up by outputFileTracing.
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public

# The `data/` directory is the Fly volume mount target. Pre-create it owned
# by nextjs so the app can write SQLite WAL files + session file dirs on first
# run without a chown step.
RUN mkdir -p /app/data && chown -R nextjs:nodejs /app/data

USER nextjs
EXPOSE 8080
CMD ["node", "server.js"]
