#!/usr/bin/env bash
# Untuk VPS baru yang khusus menjalankan SIPENA.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
domain=${1:-}
[[ $domain =~ ^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$ ]] || { echo 'Masukkan domain tanpa https://'; exit 1; }
docker compose version
if [[ ! -e .env ]]; then
  [[ -z $(docker volume ls -q --filter label=com.docker.compose.project=sipena) ]] || { echo 'Volume lama ditemukan. Pulihkan .env dari backup.'; exit 1; }
  {
    echo "DOMAIN=$domain"
    for key in DB_PASSWORD WEB_PASSWORD JWT_SECRET; do
      printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
    done
  } > .env
fi
source .env
[[ $DOMAIN == "$domain" ]]
docker compose config --quiet
docker compose build
docker compose up -d --wait db
export DATABASE_URL="postgresql://postgres:$DB_PASSWORD@db:5432/sipena"
export DATABASE_URL_UNPOOLED="$DATABASE_URL"
docker compose run --rm --no-deps -e DATABASE_URL -e DATABASE_URL_UNPOOLED api npm run prisma:deploy
unset DATABASE_URL DATABASE_URL_UNPOOLED
export WEB_PASSWORD
docker compose exec -T -e WEB_PASSWORD db psql -v ON_ERROR_STOP=1 -U postgres -d sipena < ../runtime-role.sql
unset WEB_PASSWORD
if [[ ! -e .initialized ]]; then
  read -rsp 'Password awal admin: ' SEED_ADMIN_PASSWORD; echo
  read -rsp 'Password awal operator: ' SEED_OPERATOR_PASSWORD; echo
  export SEED_ADMIN_PASSWORD SEED_OPERATOR_PASSWORD
  docker compose run --rm --no-deps -e SEED_ADMIN_PASSWORD -e SEED_OPERATOR_PASSWORD -e SEED_FIXTURE_DIR=/empty api npm run db:seed
  unset SEED_ADMIN_PASSWORD SEED_OPERATOR_PASSWORD
  touch .initialized
fi
docker compose up -d
for route in health/ready login; do
  curl -fsS --retry 12 --retry-all-errors --retry-delay 5 --max-time 10 "https://$DOMAIN/$route" >/dev/null
done
echo "SIPENA tersedia di https://$DOMAIN/login"
