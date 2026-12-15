import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '../../api');
const username = process.env.E2E_WEB_USERNAME ?? 'e2e_web_admin';

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const lines = readFileSync(path.join(apiRoot, '.env'), 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const match = /^DATABASE_URL\s*=\s*(.*)$/.exec(line.trim());
    if (match) return match[1]!.replace(/^['"]|['"]$/g, '');
  }
  throw new Error('DATABASE_URL tidak ditemukan di environment maupun apps/api/.env');
}

export default async function globalTeardown(): Promise<void> {
  process.env.DATABASE_URL = loadDatabaseUrl();
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { username } });
    await prisma.auditLog.deleteMany({ where: { actorName: username } });
    if (user) {
      await prisma.auditLog.deleteMany({ where: { actorId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  } finally {
    await prisma.$disconnect();
  }
}
