import { expect, test } from '@playwright/test';

const USERNAME = process.env.E2E_WEB_USERNAME ?? 'e2e_web_admin';
const PASSWORD = process.env.E2E_WEB_PASSWORD!;

test.describe('SIPENA web smoke', () => {
  test('halaman publik menampilkan wizard, template, dan panduan', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Layanan surat sekolah/i }),
    ).toBeVisible();
    await expect(
      page.getByRole('region', { name: /Langkah 1: Kategori & Jenis Surat/i }),
    ).toBeVisible();
    await page.getByRole('tab', { name: /Guru & Staf/i }).click();
    await expect(page.getByRole('heading', { name: 'Surat Permohonan Cuti' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Lanjut ke/ })).toHaveCount(0);

    await page.getByRole('tab', { name: /Umum \/ Eksternal/i }).click();
    await expect(page.getByRole('button', { name: /Surat Pengantar/i })).toBeVisible();
    await expect(page.locator('a[href="/login"]')).toHaveCount(0);
    await page.getByRole('tab', { name: /Siswa/i }).click();
    await expect(page.getByText('Surat Dispensasi Kegiatan', { exact: true })).toBeVisible();

    await page.goto('/panduan');
    await expect(page.getByText('Cara membuat surat umum')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Panduan Penggunaan' })).toBeVisible();
  });

  test('pengguna publik dapat membuat surat Surat Pengantar dan mengunduh DOCX', async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.goto('/');
    await page.getByRole('tab', { name: /Umum \/ Eksternal/i }).click();
    await page.getByRole('button', { name: /Surat Pengantar/i }).click();
    await page.getByRole('button', { name: 'Lanjut ke Isi Detail' }).click();

    await expect(page.getByRole('heading', { name: /Langkah 3: Isi Detail Surat/i })).toBeVisible();
    await page.locator('#field-tujuan').fill('Kantor Dinas Pendidikan');
    await page.locator('#field-alamat_tujuan').fill('Wonosan, Gunungkidul');
    await page.locator('#field-jenis_barang').fill('Berkas usulan kegiatan');
    await page.locator('#field-jumlah_barang').fill('1 berkas');
    await page
      .locator('#field-keterangan_pengantar')
      .fill('Dikirim dengan hormat, agar mendapat penyelesaian sebagaimana mestinya.');

    // A delayed preview must not replace a newer edit.
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/letters/preview', async (route) => {
      await pending;
      await route.continue();
    }, { times: 1 });
    const previewRequest = page.waitForRequest('**/api/letters/preview');
    const next = page.getByRole('button', { name: 'Lanjut ke Ringkasan Data' });
    await next.click();
    await previewRequest;
    await page.locator('#field-alamat_tujuan').fill('Wonosari, Gunungkidul');
    release();
    await expect(next).toBeEnabled();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await next.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Ringkasan Data Surat')).toBeVisible();
    await expect(dialog.getByText('Tujuan / Penerima')).toBeVisible();
    await expect(dialog.getByText('Kantor Dinas Pendidikan')).toBeVisible();
    await expect(dialog.getByText('Otomatis saat unduh')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Unduh Word (.docx)' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.docx$/i);

    await expect(dialog.getByText('Nomor surat dialokasikan')).toBeVisible();
    await expect(dialog.getByText(/\/SMADA\//).first()).toBeVisible();

    // PDF opsional: bila LibreOffice tidak tersedia, tampil pesan jelas di dialog.
    const response = page.waitForResponse(
      (res) => res.url().endsWith('/letters/generate') && res.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Unduh PDF (.pdf)' }).click();
    const pdf = await response;
    if (pdf.status() === 503 && process.env.REQUIRE_PDF !== '1') {
      await expect(dialog.getByRole('alert')).toContainText(/PDF|LibreOffice/i);
    } else {
      expect(pdf.status()).toBe(201);
      expect(pdf.headers()['content-type']).toContain('application/pdf');
    }
  });

  test('login staf membuka dashboard dan menu sesuai peran', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(USERNAME);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

    await expect(page.getByRole('link', { name: /Buat surat/i })).toHaveCount(0);
    await page.getByRole('link', { name: 'Tambah Template' }).click();
    await expect(page.getByRole('dialog', { name: 'Template Kustom Baru' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.goto('/admin');
    await page.locator('#version-target').selectOption({ index: 1 });
    await page.getByRole('link', { name: 'Unggah Versi Baru' }).click();
    await expect(page.getByRole('dialog', { name: 'Unggah Versi Baru' })).toBeVisible();
    await page.keyboard.press('Escape');

    const nav = page.getByRole('navigation', { name: 'Navigasi ruang kerja' });
    await expect(nav.getByRole('link', { name: /Riwayat Surat/i })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Arsip Surat/i })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Template Surat/i })).toBeVisible();

    await nav.getByRole('link', { name: /Riwayat Surat/i }).click();
    await expect(page).toHaveURL(/\/admin\/riwayat$/);
    await expect(page.getByRole('heading', { name: 'Riwayat Surat' })).toBeVisible();

    await page.getByRole('button', { name: 'Hari ini', exact: true }).click();
    await expect(page.locator('#history-start')).toHaveValue(/\d{4}-\d{2}-\d{2}/);
    await nav.getByRole('link', { name: 'Template Surat' }).click();
    await page.locator('#template-search').fill('Pengantar');
    await expect(page.getByText(/Surat Pengantar/i).first()).toBeVisible();
    await page.getByRole('button', { name: 'Riwayat versi' }).first().click();
    await expect(page.getByRole('button', { name: /Unduh v1/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await nav.getByRole('link', { name: 'Pengguna' }).click();
    await page.getByRole('button', { name: 'Tambah Pengguna' }).click();
    await expect(page.locator('#new-username')).toBeVisible();
    await page.keyboard.press('Escape');
    for (const width of [375, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    }
    await page.context().clearCookies();
    await page.goto('/admin');
    await expect(page).toHaveURL(/\/login/);
  });

  test('login dengan kredensial salah menampilkan pesan kesalahan', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(USERNAME);
    await page.locator('#password').fill('PasswordSalah12345');
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
    await expect(page.getByRole('alert')).toContainText(/Username atau password salah/i);
  });
  for (const width of [375, 768, 1280, 1440]) {
    test('layanan surat pada lebar ' + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto('/');
      await expect(page.getByRole('button', { name: /Surat Pengantar/i })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.getByRole('button', { name: /Surat Pengantar/i }).click();
      await page.getByRole('button', { name: 'Lanjut ke Isi Detail' }).click();
      await expect(page.locator('#field-tujuan')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
    });
  }
});
