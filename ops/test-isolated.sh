#!/usr/bin/env bash
# Jalankan dari root setelah npm run build. Hanya gunakan berkas dan DB sementara.
set -euo pipefail
umask 077
export SIPENA_TEST_DB=1 SIPENA_ISOLATED=1 NODE_ENV=test
export COOKIE_SECURE=0 PUBLIC_LETTERS_ENABLED=1 SWAGGER_ENABLED=0
export HOST=127.0.0.1 PORT=3000 E2E_API_PORT=3000 E2E_WEB_PORT=5173
export CORS_ORIGINS=http://localhost:5173 WEB_ORIGIN=http://localhost:5173
export NUMBER_SUFFIX=SMADA
unset SEED_FIXTURE_DIR ALLOW_REAL_MASTER_SEED HEADMASTER_NIP
unset E2E_WEB_USERNAME E2E_WEB_PASSWORD E2E_CREATED_ID QA_CAPTURE
export POSTGRES_PASSWORD JWT_SECRET SEED_ADMIN_PASSWORD SEED_OPERATOR_PASSWORD STORAGE_ROOT
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 48)
SEED_ADMIN_PASSWORD=A1$(openssl rand -hex 24)
SEED_OPERATOR_PASSWORD=A1$(openssl rand -hex 24)
STORAGE_ROOT=$(mktemp -d /tmp/sipena-e2e.XXXXXXXX)
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker stop -t 2 "$container" >/dev/null || true; fi
  if [[ "$STORAGE_ROOT" == /tmp/sipena-e2e.???????? ]]; then rm -rf -- "$STORAGE_ROOT"; fi
}
trap cleanup EXIT
container=$(docker run --rm -d --pull=never -e POSTGRES_PASSWORD -p 127.0.0.1::5432 postgres:15-alpine)
port=$(docker port "$container" 5432/tcp)
[[ "$port" =~ ^127\.0\.0\.1:[0-9]+$ ]]
export DATABASE_URL="postgresql://postgres:$POSTGRES_PASSWORD@$port/postgres"
export DATABASE_URL_UNPOOLED="$DATABASE_URL"
for i in {1..30}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
docker exec "$container" pg_isready -h 127.0.0.1 -U postgres
npm run prisma:deploy
npm run db:seed
export WEB_PASSWORD
WEB_PASSWORD=$(openssl rand -hex 24)
docker exec -i -e WEB_PASSWORD "$container" psql -v ON_ERROR_STOP=1 -U postgres < ops/runtime-role.sql
audit_permissions=$(docker exec "$container" psql -At -U postgres -c \
  "SELECT has_table_privilege('sipena_web', '\"AuditLog\"', 'INSERT'), has_table_privilege('sipena_web', '\"AuditLog\"', 'UPDATE, DELETE')")
[[ "$audit_permissions" == 't|f' ]]
unset WEB_PASSWORD
unset SEED_ADMIN_PASSWORD SEED_OPERATOR_PASSWORD POSTGRES_PASSWORD
npm run test:e2e
