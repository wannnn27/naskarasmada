FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY apps apps
RUN npm run prisma:generate && npm run build

FROM build AS api
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer fonts-liberation && rm -rf /var/lib/apt/lists/* \
 && install -d -o node -g node /storage && mkdir /empty \
 && for file in guru murid kode_arsip; do echo '[]' > /empty/$file.json; done
USER node
WORKDIR /app/apps/api
COPY ops/render/start.sh /app/start.sh
ENV NODE_ENV=production HOST=0.0.0.0 COOKIE_SECURE=1 TRUST_PROXY=1 SERVE_WEB=1 \
    STORAGE_DRIVER=postgres STORAGE_ROOT=/storage PUBLIC_LETTERS_ENABLED=0 \
    LIBREOFFICE_PATH=/usr/bin/libreoffice SEED_FIXTURE_DIR=/empty
CMD ["sh", "/app/start.sh"]
