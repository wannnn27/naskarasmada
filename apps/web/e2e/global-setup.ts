import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

export const E2E_WEB_USERNAME = process.env.E2E_WEB_USERNAME ?? 'e2e_web_admin';
export const E2E_WEB_PASSWORD = process.env.E2E_WEB_PASSWORD!;

export default async function globalSetup(): Promise<void> {
  if (!process.env.DATABASE_URL || !E2E_WEB_PASSWORD)
    throw new Error('Database dan akun uji belum siap');
  const prisma = new PrismaClient();
  try {
    const created = await prisma.user.create({
      data: {
        username: E2E_WEB_USERNAME,
        passwordHash: await argon2.hash(E2E_WEB_PASSWORD, { type: argon2.argon2id }),
        role: 'ADMIN',
        active: true,
        mustChangePassword: false,
      },
    });
    process.env.E2E_CREATED_ID = created.id;
  } finally {
    await prisma.$disconnect();
  }
}
