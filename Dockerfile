# Würfelchronist: ein Image mit Server und gebauter Oberfläche.
# Bauen: docker compose build   (siehe docs/INSTALLATION-DOCKER.md)

ARG NODE_VERSION=22-bookworm-slim

# ---------- 1. Oberfläche bauen ----------
FROM node:${NODE_VERSION} AS bau
RUN npm install -g pnpm@10.28.0 && pnpm config set store-dir /pnpm-store
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @wuerfelchronist/web build

# ---------- 2. Nur Laufzeit-Abhängigkeiten des Servers ----------
FROM node:${NODE_VERSION} AS abh
RUN npm install -g pnpm@10.28.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --prod --filter @wuerfelchronist/server...

# ---------- 3. Laufzeit ----------
FROM node:${NODE_VERSION}
LABEL org.opencontainers.image.title="Würfelchronist" \
      org.opencontainers.image.version="1.4.1" \
      org.opencontainers.image.source="https://github.com/Galaktron234/Wuerfelchronist"
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    WUERFELCHRONIST_DATA_DIR=/daten \
    WUERFELCHRONIST_WEB_ROOT=/app/apps/web/dist \
    WUERFELCHRONIST_TRUST_PROXY=1 \
    TZ=Europe/Berlin
WORKDIR /app
COPY --from=abh /app ./
COPY tsconfig.base.json ./
COPY packages/shared/src packages/shared/src
COPY packages/shared/tsconfig.json packages/shared/
COPY apps/server/src apps/server/src
COPY apps/server/scripts apps/server/scripts
COPY apps/server/tsconfig.json apps/server/
COPY data data
COPY --from=bau /app/apps/web/dist apps/web/dist
COPY docker/einstieg.sh /usr/local/bin/einstieg
COPY docker/wuerfelchronist.sh /usr/local/bin/wuerfelchronist
RUN chmod 755 /usr/local/bin/einstieg /usr/local/bin/wuerfelchronist && mkdir -p /daten && chown node:node /daten
VOLUME /daten
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["einstieg"]
WORKDIR /app/apps/server
CMD ["node", "--import", "tsx", "src/main.ts"]
