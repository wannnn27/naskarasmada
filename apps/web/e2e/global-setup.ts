import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '../../api');

function loadDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(apiRoot, '.env');
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const match = /^DATABASE_URL\s*=\s*(.*)$/.exec(line.trim());
    if (match) return match[1]!.replace(/^['"]|['"]$/g, '');
  }
  throw new Error('DATABASE_URL tidak ditemukan di environment maupun apps/api/.env');
}

export const E2E_WEB_USERNAME = process.env.E2E_WEB_USERNAME ?? 'e2e_web_admin';
export const E2E_WEB_PASSWORD = process.env.E2E_WEB_PASSWORD ?? 'RahasiaE2e12345';

export default async function globalSetup(): Promise<void> {
  process.env.DATABASE_URL = loadDatabaseUrl();
  const prisma = new PrismaClient();
  try {
    await prisma.auditLog.deleteMany({ where: { actorName: E2E_WEB_USERNAME } });
    await prisma.user.deleteMany({ where: { username: E2E_WEB_USERNAME } });
    await prisma.user.create({
      data: {
        username: E2E_WEB_USERNAME,
        passwordHash: await argon2.hash(E2E_WEB_PASSWORD, { type: argon2.argon2id }),
        role: 'ADMIN',
        active: true,
        mustChangePassword: false,
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}
