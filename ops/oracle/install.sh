#!/usr/bin/env bash
# Dedicated SIPENA instance only. The public demo is managed separately.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
origin=${1:-https://tu.invalid}
[[ $origin =~ ^https://([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$ && $origin != *.pages.dev ]] || {
  echo 'Gunakan origin HTTPS privat tanpa path.' >&2
  exit 1
}
docker compose version
state="$HOME/.config/sipena-tu"
mkdir -p "$state"
if [[ ! -f $state/server.env ]]; then
  existing=$(docker volume ls -q --filter label=com.docker.compose.project=sipena-tu)
  [[ -z $existing && ! -e "$state/initialized" ]] || { echo 'Pulihkan konfigurasi database lama terlebih dahulu.' >&2; exit 1; }
  for key in DB_PASSWORD WEB_PASSWORD JWT_SECRET; do
    value=$(openssl rand -hex 32)
    printf '%s=%s\n' "$key" "$value"
  done > "$state/server.env.tmp"
  mv "$state/server.env.tmp" "$state/server.env"
fi
set -a
source "$state/server.env"
set +a
export TU_ORIGIN="$origin"
compose() { docker compose --profile maintenance "$@"; }
compose config --quiet
compose build maintenance api
compose up --wait -d db
compose run --no-deps --rm maintenance
compose exec -T -e WEB_PASSWORD db psql -v ON_ERROR_STOP=1 -U postgres -d sipena < ../runtime-role.sql
if [[ ! -f $state/initialized ]]; then
  if [[ ! -s $state/initial-password ]]; then
    printf 'Tu4-' > "$state/initial-password.tmp"
    openssl rand -hex 24 >> "$state/initial-password.tmp"
    mv "$state/initial-password.tmp" "$state/initial-password"
  fi
  export SEED_ADMIN_PASSWORD
  SEED_ADMIN_PASSWORD=$(cat "$state/initial-password")
  compose run --no-deps --rm -e SEED_ADMIN_PASSWORD maintenance node ops/cloudflare-tu/bootstrap.cjs
  unset SEED_ADMIN_PASSWORD
  touch "$state/initialized"
fi
compose up -d --wait api
curl -fsS http://127.0.0.1:8080/health/ready
echo
echo "SIPENA TU siap di loopback server. Origin HTTPS yang diizinkan $origin"
