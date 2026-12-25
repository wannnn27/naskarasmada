import { randomBytes } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

test('operator mengganti password sementara, masuk kembali dan keluar', async ({ page }) => {
  const prisma = new PrismaClient();
  const initial = randomBytes(20).toString('hex') + 'A1';
  const replacement = randomBytes(20).toString('hex') + 'B2';
  const account = await prisma.user.create({
    data: {
      username: 'e2e_operator_' + randomBytes(6).toString('hex'),
      role: 'OPERATOR',
      passwordHash: await argon2.hash(initial),
      mustChangePassword: true,
    },
  });
  try {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Lupa password?' }).click();
    await page.locator('#username').fill(account.username);
    await page.locator('#password').fill(initial);
    await page.getByRole('button', { name: 'Lanjut ke reset password' }).click();
    await expect(page).toHaveURL(/\/ubah-password$/);
    await page.locator('#currentPassword').fill(initial);
    await page.locator('#newPassword').fill(replacement);
    await page.locator('#confirmPassword').fill(replacement);
    await page.getByRole('button', { name: 'Simpan Password Baru' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.locator('#username').fill(account.username);
    await page.locator('#password').fill(replacement);
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('main').getByRole('link', { name: 'Buat Surat' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tambah Template' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Keluar dari akun' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login$/);
  } finally {
    await prisma.auditLog.deleteMany({ where: { actorId: account.id } });
    await prisma.user.delete({ where: { id: account.id } });
    await prisma.$disconnect();
  }
});
