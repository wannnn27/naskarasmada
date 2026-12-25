import { PrismaClient } from '@prisma/client';

const username = process.env.E2E_WEB_USERNAME;

export default async function globalTeardown(): Promise<void> {
  if (!process.env.DATABASE_URL || !username || !process.env.E2E_CREATED_ID) return;
  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { username } });
    if (user && user.id === process.env.E2E_CREATED_ID) {
      await prisma.auditLog.deleteMany({ where: { actorName: username } });
      await prisma.auditLog.deleteMany({ where: { actorId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  } finally {
    await prisma.$disconnect();
  }
}
