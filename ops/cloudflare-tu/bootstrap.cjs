// Maintenance command for an empty, migrated database. This module is deliberately
// excluded from the runtime image; container restarts never re-seed the database.
const path = require('node:path');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../apps/api');
process.chdir(root);
const api = createRequire(path.join(root, 'package.json'));
process.env.SIPENA_ISOLATED = '1';
const { NestFactory } = api('@nestjs/core');
const { AppModule } = api('./dist/app.module');
const { PrismaService } = api('./dist/database/prisma.service');
const { AuthService } = api('./dist/modules/auth/auth.service');
const { LetterTemplatesService } = api('./dist/modules/letter-templates/letter-templates.service');

async function run() {
  const { SEED_ADMIN_PASSWORD: password, SEED_ADMIN_USERNAME: username = 'admin' } = process.env;
  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.STORAGE_DRIVER !== 'postgres' ||
    process.env.PUBLIC_LETTERS_ENABLED !== '0' ||
    process.env.COOKIE_SECURE !== '1' ||
    !process.env.DATABASE_URL ||
    !process.env.DATABASE_URL_UNPOOLED ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/.test(username) ||
    !password ||
    password.length < 16 ||
    password.length > 128 ||
    !/[a-z]/i.test(password) ||
    !/\d/.test(password)
  ) {
    throw Error('Konfigurasi bootstrap TU belum lengkap.');
  }
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    const db = app.get(PrismaService);
    if (
      (
        await Promise.all([
          db.user.count(),
          db.letter.count(),
          db.employee.count(),
          db.student.count(),
          db.archiveCode.count(),
        ])
      ).some(Boolean)
    )
      throw Error('Database bukan instalasi baru.');
    await app.get(LetterTemplatesService).syncBuiltins(null);
    const passwordHash = await AuthService.hashPassword(password);
    await db.user.create({
      data: { username, role: 'ADMIN', passwordHash, mustChangePassword: true, active: true },
    });
    console.log('Template bawaan dan satu admin TU dibuat. Ganti kata sandi saat masuk pertama.');
  } finally {
    await app.close();
  }
}
run().catch(() => {
  console.error(
    'Bootstrap ditolak. Periksa konfigurasi, migrasi dan pastikan database TU masih kosong.',
  );
  process.exitCode = 1;
});
