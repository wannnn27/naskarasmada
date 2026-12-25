#!/bin/sh
set -eu
export WEB_ORIGIN="${RENDER_EXTERNAL_URL:?}"
export CORS_ORIGINS="$WEB_ORIGIN"
export DATABASE_URL_UNPOOLED="${DATABASE_URL:?}"
# Stop before migrations if this is a previous filesystem installation.
seed=$(node <<'JS'
const db = new (require('@prisma/client').PrismaClient)();
async function check() {
  const [schema] = await db.$queryRaw`SELECT to_regclass('"User"') IS NOT NULL AS users,
    to_regclass('"PrivateFile"') IS NOT NULL AS files`;
  if (schema.users && !schema.files) throw Error('Gunakan database kosong khusus Render');
  if (schema.users && await db.letterTemplateVersion.count() && !(await db.privateFile.count())) {
    throw Error('Template lama membutuhkan migrasi berkas');
  }
  if (!schema.users || await db.user.count() === 0) console.log('yes');
}
check().catch(() => {
  console.error('Gagal memverifikasi database. Gunakan koneksi langsung ke database Neon baru.');
  process.exitCode = 1;
}).finally(() => db.$disconnect());
JS
)
npm run prisma:deploy
if [ "$seed" = yes ] && [ -n "${SEED_ADMIN_PASSWORD:-}" ] && [ -n "${SEED_OPERATOR_PASSWORD:-}" ]; then
  npm run db:seed
fi
unset SEED_ADMIN_PASSWORD SEED_OPERATOR_PASSWORD
exec node dist/main.js
