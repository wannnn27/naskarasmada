import { expect, test } from '@playwright/test';

const USERNAME = process.env.E2E_WEB_USERNAME ?? 'e2e_web_admin';
const PASSWORD = process.env.E2E_WEB_PASSWORD ?? 'RahasiaE2e12345';

test.describe('SIPENA web smoke', () => {
  test('halaman publik menampilkan wizard, template, dan panduan', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Buat surat resmi sekolah lebih cepat dan rapi/i }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Langkah 1: Kategori & Jenis Surat/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Surat Keterangan Resmi/i })).toBeVisible();

    await page.getByRole('tab', { name: /Umum \/ Eksternal/i }).click();
    await expect(page.getByRole('button', { name: /Surat Pengantar/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Masuk Staf' })).toBeVisible();

    await page.goto('/panduan');
    await expect(page.getByRole('heading', { name: 'Panduan Penggunaan' })).toBeVisible();
  });

  test('pengguna publik dapat membuat surat Surat Pengantar dan mengunduh DOCX', async ({ page }) => {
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

    await page.getByRole('button', { name: 'Lanjut ke Ringkasan Data' }).click();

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
    await dialog.getByRole('button', { name: 'Unduh PDF (.pdf)' }).click();
    await expect(dialog.getByRole('alert')).toContainText(/PDF|LibreOffice/i, { timeout: 15_000 });
  });

  test('login staf membuka dashboard dan menu sesuai peran', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(USERNAME);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Navigasi ruang kerja' });
    await expect(nav.getByRole('link', { name: /Riwayat Surat/i })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Arsip Surat/i })).toBeVisible();
    await expect(nav.getByRole('link', { name: /Template Surat/i })).toBeVisible();

    await nav.getByRole('link', { name: /Riwayat Surat/i }).click();
    await expect(page).toHaveURL(/\/admin\/riwayat$/);
    await expect(page.getByRole('heading', { name: 'Riwayat Surat' })).toBeVisible();

    await page.context().clearCookies();
  });

  test('login dengan kredensial salah menampilkan pesan kesalahan', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(USERNAME);
    await page.locator('#password').fill('PasswordSalah12345');
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
    await expect(page.getByRole('alert')).toContainText(/Username atau password salah/i);
  });
});
