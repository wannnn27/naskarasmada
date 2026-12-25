import { chromium } from '@playwright/test';
import { randomUUID, X509Certificate, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import argon2 from 'argon2';
import { PrismaClient } from '@prisma/client';
import { env, origin, root } from './stage.mjs';

const cert = new X509Certificate(fs.readFileSync(path.join(root, 'cert.pem')));
const pin = createHash('sha256')
  .update(cert.publicKey.export({ format: 'der', type: 'spki' }))
  .digest('base64');
const client = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--ignore-certificate-errors-spki-list=' + pin],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } });
const username = 'uat_check_' + randomUUID();
const old = randomUUID() + 'A9';
const next = randomUUID() + 'A9';
let user;
const errors = [];
page.on('pageerror', (e) => errors.push(e.name));
async function login(password) {
  await page.locator('#username').fill(username);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
}
try {
  user = await client.user.create({
    data: {
      username,
      role: 'ADMIN',
      active: true,
      mustChangePassword: true,
      passwordHash: await argon2.hash(old),
    },
  });
  await page.goto(origin + '/login');
  await login(old);
  await page.waitForURL(origin + '/ubah-password');
  for (const [field, value] of Object.entries({
    currentPassword: old,
    newPassword: next,
    confirmPassword: next,
  }))
    await page.locator('#' + field).fill(value);
  await page.getByRole('button', { name: 'Simpan Password Baru' }).click();
  await page.waitForURL(origin + '/login');
  await login(next);
  await page.waitForURL(origin + '/admin');
  await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
  await page.screenshot({ path: path.join(root, 'dashboard-uat.png') });
  await page.goto(origin + '/admin/riwayat');
  await page.getByRole('link', { name: 'Detail', exact: true }).first().click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Word', exact: true }).click();
  const word = await download;
  assert.match(word.suggestedFilename(), /\.docx$/);
  assert.equal(await word.failure(), null);
  await page.getByRole('button', { name: 'Pratinjau PDF' }).click();
  await page.locator('iframe[title="Isi surat PDF"][src^="blob:"]').waitFor({ timeout: 100000 });
  assert.equal(errors.length, 0);
  console.log('HTTPS UAT OK: ganti password, login ulang, dashboard, riwayat, Word, pratinjau PDF');
} finally {
  await browser.close();
  if (user)
    await client.user.update({
      where: { id: user.id },
      data: { active: false, tokenVersion: { increment: 1 } },
    });
  await client.$disconnect();
}
