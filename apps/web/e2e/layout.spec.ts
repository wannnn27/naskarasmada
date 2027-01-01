import axe from 'axe-core';
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

test('navigasi, keterbacaan dan lebar semua modul', async ({ page, request }) => {
  test.setTimeout(200000);
  const dir = process.env.QA_CAPTURE;
  if (dir) mkdirSync(dir, { recursive: true });
  const csrf = await (await request.get('/api/auth/csrf')).json();
  const generated = await request.post('/api/letters/generate', {
    headers: { 'x-csrf-token': csrf.csrfToken },
    data: {
      requestId: 'e2e-layout-' + Date.now(),
      templateKey: 'surat_pengantar_umum',
      tanggalSurat: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' }),
      fields: {
        tujuan: 'Kantor Dinas Pendidikan',
        alamat_tujuan: 'Wonosari',
        jenis_barang: 'Berkas usulan kegiatan',
        jumlah_barang: '1 berkas',
        keterangan_pengantar: 'Dikirim dengan hormat.',
      },
    },
  });
  expect(generated.status()).toBe(201);
  const confirm = await request.post('/api/letters/' + generated.headers()['x-letter-id'] + '/confirm-download', {
    headers: { 'x-csrf-token': csrf.csrfToken },
    data: { receipt: generated.headers()['x-download-receipt'] },
  });
  expect(confirm.status()).toBe(204);
  await page.goto('/login');
  await page.locator('#username').fill(process.env.E2E_WEB_USERNAME!);
  await page.locator('#password').fill(process.env.E2E_WEB_PASSWORD!);
  await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const issues: string[] = [];
  for (const route of [
    'admin',
    'admin/riwayat',
    'detail',
    'admin/arsip',
    'admin/template',
    'admin/master',
    'admin/pengguna',
    'admin/audit',
    'admin/panduan',
    '',
    'ubah-password',
    'login',
    'panduan',
  ]) {
    if (route === 'login') await page.context().clearCookies();
    if (route === 'detail') {
      const link = page.getByRole('link', { name: 'Detail', exact: true }).first();
      await expect(link).toBeVisible();
      await link.click();
      await page.getByRole('button', { name: 'Pratinjau PDF' }).waitFor();
      if (process.env.REQUIRE_PDF === '1') {
        await page.getByRole('button', { name: 'Pratinjau PDF' }).click();
        await expect(page.locator('iframe[title="Isi surat PDF"]')).toHaveAttribute(
          'src',
          /^blob:/,
          { timeout: 100000 },
        );
        await page.getByRole('button', { name: 'Tutup', exact: true }).click();
      }
    } else await page.goto('/' + route);
    if (route === 'admin/riwayat') {
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
      await expect(page.getByRole('link', { name: 'Log Audit' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    }
    await page.locator('h1').first().waitFor();
    if (route === 'detail') {
      // The embedded PDF viewer may keep a connection open after the dialog closes.
      await expect(page.getByRole('dialog')).toHaveCount(0);
    } else await page.waitForLoadState('networkidle');
    const name = route.replace('/', '-') || 'wizard';
    await page.addScriptTag({ content: axe.source });
    for (const width of [1440, 1280, 768, 375, 320]) {
      await page.setViewportSize({ width, height: 860 });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (overflow > 0) issues.push(name + ' ' + width + ' overflow ' + overflow);
      if (dir && [1440, 375].includes(width))
        await page.screenshot({
          path: join(dir, name + '-' + width + '.png'),
          animations: 'disabled',
          fullPage: true,
        });
      if ([1440, 375].includes(width)) {
        const violations = await page.evaluate(async () => {
          const { violations } = await (
            window as Window & typeof globalThis & { axe: typeof axe }
          ).axe.run({
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          });
          return violations.map((v) => [
            v.id,
            v.nodes.length,
            v.nodes[0].target,
            v.nodes[0].failureSummary?.slice(-165),
          ]);
        });
        if (violations.length) issues.push(name + ' ' + width + ' ' + JSON.stringify(violations));
      }
    }
  }
  expect(issues).toEqual([]);
});
