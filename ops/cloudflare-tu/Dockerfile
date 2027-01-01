FROM node:24-bookworm-slim AS compile
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/api/prisma/schema.prisma apps/api/prisma/
RUN npm ci --no-audit --no-fund
COPY apps/api/tsconfig*.json apps/api/nest-cli.json apps/api/
COPY apps/api/src apps/api/src
COPY apps/web/tsconfig*.json apps/web/index.html apps/web/vite.config.ts apps/web/
COPY apps/web/src apps/web/src
COPY apps/web/public apps/web/public
RUN npm run prisma:generate && npm run build -w @esurat/api && VITE_API_URL=/api npm run build:tu -w @esurat/web
FROM compile AS build
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund && test -f node_modules/.prisma/client/index.js && mkdir -p apps/api/node_modules

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl ca-certificates libreoffice-writer fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/apps/api
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/apps/api/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY --from=build /app/apps/web/dist-tu /app/apps/web/dist
COPY apps/api/assets/templates/*.docx ./assets/templates/
USER node
ENV SIPENA_ISOLATED=1 NODE_ENV=production HOST=0.0.0.0 PORT=8080 SERVE_WEB=1 \
    COOKIE_SECURE=1 TRUST_PROXY=1 PUBLIC_LETTERS_ENABLED=0 SWAGGER_ENABLED=0 \
    STORAGE_DRIVER=postgres LIBREOFFICE_PATH=/usr/bin/libreoffice
EXPOSE 8080
CMD ["node","dist/main.js"]
