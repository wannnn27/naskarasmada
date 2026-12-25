#!/usr/bin/env bash
# Run under the dedicated staging user. No seeds, schema changes or sudo.
set -euo pipefail
: "${SIPENA_ORIGIN:?}" "${GITHUB_SHA:?}" "${GITHUB_RUN_ID:?}" "${GITHUB_RUN_ATTEMPT:?}"
base="$HOME/sipena-staging"
[[ "$GITHUB_SHA" =~ ^[a-f0-9]{40}$ && "$GITHUB_RUN_ID" =~ ^[0-9]+$ && "$GITHUB_RUN_ATTEMPT" =~ ^[0-9]+$ ]]
old=$(readlink -e "$base/current")
[[ -L "$base/current" && "$old" == "$base/releases/"* && -f "$old/ops/probe.mjs" ]]
exec 9>"$base/activation.lock"
flock -n 9
sha256sum --check sipena.tar.gz.sha256
next="$base/releases/$GITHUB_SHA-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
mkdir "$next"
tar --no-same-owner -xzf sipena.tar.gz -C "$next"
cd "$next"
npm ci --omit=dev --no-audit
# Requires an existing pre-migrated DB and protected Prisma-only environment.
(
  set -a
  source "$base/prisma.env"
  set +a
  ./node_modules/.bin/prisma generate --schema apps/api/prisma/schema.prisma
  ./node_modules/.bin/prisma migrate status --schema apps/api/prisma/schema.prisma
)
switch_to(){
  ln -s "$1" "$base/next-$$" && mv -Tf "$base/next-$$" "$base/current" &&
  systemctl --user restart sipena-staging.service
}
healthy(){
  for i in {1..12}; do
    if node "$1/ops/probe.mjs"; then return 0; fi
    sleep 3
  done
  return 1
}
if switch_to "$next" && healthy "$next"; then
  echo "Activated $GITHUB_SHA"
else
  echo "Activation failed, restoring $old" >&2
  switch_to "$old" && healthy "$old" || echo "URGENT: rollback needs operator intervention" >&2
  exit 1
fi
