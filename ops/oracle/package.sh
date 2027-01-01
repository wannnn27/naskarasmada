#!/usr/bin/env bash
# Pipe the resulting archive over SSH. Exclude database dumps and working files.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ ! -t 1 ]] || { echo 'Alihkan keluaran ke berkas .tar.gz atau SSH.' >&2; exit 1; }
tar --create --gzip --file=- --exclude='.*' --exclude='~$*' --exclude='*.key' --exclude='*.pem' \
  package.json package-lock.json apps/{api,web}/{package.json,tsconfig*.json,src} \
  apps/api/nest-cli.json apps/api/assets/templates/*.docx apps/api/prisma/schema.prisma \
  apps/api/prisma/migrations/{migration_lock.toml,*/migration.sql} \
  apps/web/{public,index.html,vite.config.ts} ops/cloudflare-tu/{Dockerfile,Dockerfile.dockerignore,bootstrap.cjs} \
  ops/oracle/{compose.yaml,install.sh} ops/runtime-role.sql
