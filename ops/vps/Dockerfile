FROM node:24-bookworm-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY apps apps
RUN npm run prisma:generate && npm run build

FROM caddy:2-alpine AS web
COPY --from=build /app/apps/web/dist /srv
COPY ops/vps/Caddyfile /etc/caddy/Caddyfile

FROM build AS api
RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer fonts-liberation && rm -rf /var/lib/apt/lists/* \
 && install -d -o node -g node /storage && mkdir /empty \
 && for file in guru murid kode_arsip; do echo '[]' > /empty/$file.json; done
USER node
WORKDIR /app/apps/api
CMD ["node","dist/main.js"]
