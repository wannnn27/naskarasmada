import { readFile } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

const USERNAME = process.env.E2E_WEB_USERNAME ?? 'e2e_web_admin';
const PASSWORD = process.env.E2E_WEB_PASSWORD!;

test.describe('SIPENA web smoke', () => {
  test('halaman publik menampilkan wizard, template, dan panduan', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Layanan surat sekolah/i })).toBeVisible();
    await expect(
      page.getByRole('region', { name: /Langkah 1: Kategori & Jenis Surat/i }),
    ).toBeVisible();
    await page.getByRole('tab', { name: /Guru & Staf/i }).click();
    await page.getByRole('button', { name: /Surat Permohonan Cuti/ }).click();
    await expect(page.getByRole('button', { name: /Lanjut ke Isi Identitas/ })).toBeEnabled();

    await page.getByRole('tab', { name: /Umum \/ Eksternal/i }).click();
    await expect(page.getByRole('button', { name: /Surat Pengantar/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Masuk TU' })).toBeVisible();
    await page.getByRole('tab', { name: /Siswa/i }).click();
    await expect(page.getByText('Surat Dispensasi Kegiatan', { exact: true })).toBeVisible();

    await page.goto('/panduan');
    await expect(page.getByText('Cara membuat surat')).toBeVisible();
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
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      '**/api/letters/preview',
      async (route) => {
        await pending;
        await route.continue();
      },
      { times: 1 },
    );
    const previewRequest = page.waitForRequest('**/api/letters/preview');
    const next = page.getByRole('button', { name: 'Buat Pratinjau Surat' });
    await next.click();
    await previewRequest;
    await page.locator('#field-alamat_tujuan').fill('Wonosari, Gunungkidul');
    release();
    await expect(next).toBeEnabled();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await next.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/Pratinjau surat ·/)).toBeVisible();
    await expect(dialog.getByLabel(/Tujuan \/ Penerima/)).toBeVisible();
    await expect(dialog.getByRole('article').getByText('Kantor Dinas Pendidikan')).toBeVisible();
    await expect(dialog.getByText(/Otomatis saat unduh/).first()).toBeVisible();

    const paper = dialog.getByRole('article', { name: 'Isi surat' });
    await dialog.locator('#field-tujuan').fill('Tujuan setelah koreksi');
    await expect(dialog.getByRole('button', { name: /Unduh Word/ })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Perbarui pratinjau' }).click();
    await expect(paper).toContainText('Tujuan setelah koreksi');
    await expect(paper).not.toContainText('Kantor Dinas Pendidikan');
    await page.route('**/api/letters/*/confirm-download', (route) => route.abort(), { times: 1 });
    const downloadPromise = page.waitForEvent('download');
    const generated = page.waitForResponse('**/api/letters/generate');
    await dialog.getByRole('button', { name: 'Unduh Word (.docx)' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.docx$/i);

    const letterId = (await generated).headers()['x-letter-id'];
    const prisma = new PrismaClient();
    try {
      await expect(dialog.getByRole('alert')).toContainText('belum terkonfirmasi');
      expect(await prisma.archiveFile.count({ where: { letterId } })).toBe(0);
      await dialog.getByRole('button', { name: 'Coba arsipkan lagi' }).click();
      await expect(dialog.getByText('Surat sudah diarsipkan')).toBeVisible();
      await expect(dialog.getByText(/\/SMADA\//).first()).toBeVisible();
      if (process.env.REQUIRE_PDF === '1') {
        await expect(dialog.locator('canvas')).toBeVisible();
        await expect(paper).toContainText('/SMADA/');
      }
      expect(await prisma.archiveFile.count({ where: { letterId } })).toBe(1);
      expect(
        (await prisma.letter.findUniqueOrThrow({ where: { id: letterId } })).applicantName,
      ).toBe('Tujuan setelah koreksi');
    } finally {
      await prisma.$disconnect();
    }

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
      expect(pdf.headers()['x-letter-id']).toBe(letterId);
      await expect(dialog.getByRole('button', { name: /Unduh PDF/ })).toBeEnabled();
    }
  });

  test('admin memperbaiki nomor di pratinjau dan hanya mengarsipkan format yang diunduh', async ({
    page,
  }) => {
    test.setTimeout(120000);
    await page.goto('/login');
    await page.locator('#username').fill(USERNAME);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/');
    await page.getByRole('tab', { name: /Umum \/ Eksternal/i }).click();
    await page.getByRole('button', { name: /Surat Pengantar/i }).click();
    await page.getByRole('button', { name: 'Lanjut ke Isi Detail' }).click();
    await page.locator('#field-tujuan').fill('Dinas Pendidikan');
    await page.locator('#field-alamat_tujuan').fill('Wonosari');
    await page.locator('#field-jenis_barang').fill('Berkas uji');
    await page.locator('#field-jumlah_barang').fill('1 berkas');
    await page.locator('#field-keterangan_pengantar').fill('Dikirim dengan hormat.');
    await page.getByRole('button', { name: 'Buat Pratinjau Surat' }).click();
    const dialog = page.getByRole('dialog');
    const paper = dialog.getByRole('article');
    await expect(paper).toContainText('/SMADA/');
    const number = 'TEST/' + Date.now();
    await dialog.locator('#field-nomor_surat_custom').fill(number);
    const updated = page.waitForResponse('**/api/letters/preview');
    await dialog.getByRole('button', { name: /Perbarui pratinjau/ }).click();
    const { pdfBase64 } = await (await updated).json();
    await expect(paper).toContainText(number);
    if (process.env.REQUIRE_PDF === '1') {
      expect(pdfBase64).toBeTruthy();
      await expect(dialog.locator('canvas')).toBeVisible();
      await dialog.getByRole('button', { name: 'Perbesar' }).click();
      await expect(dialog.getByRole('button', { name: 'Sesuaikan lebar' })).toHaveText('125%');
      await dialog.getByRole('button', { name: 'Sesuaikan lebar' }).click();
    }
    const prisma = new PrismaClient();
    try {
      expect(await prisma.letter.count({ where: { letterNumber: number } })).toBe(0);
      for (const width of [375, 1280]) {
        await page.setViewportSize({ width, height: 850 });
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        if (process.env.QA_CAPTURE)
          await page.screenshot({
            path: process.env.QA_CAPTURE + '/preview-' + width + '.png',
          });
      }
      const pdf = process.env.REQUIRE_PDF === '1';
      const download = page.waitForEvent('download');
      await dialog.getByRole('button', { name: pdf ? /Unduh PDF/ : /Unduh Word/ }).click();
      const saved = await download;
      if (pdf) {
        const bytes = await readFile(await saved.path());
        expect(bytes.equals(Buffer.from(pdfBase64, 'base64'))).toBe(true);
      }
      await expect(dialog.getByText('Surat sudah diarsipkan')).toBeVisible();
      const files = await prisma.archiveFile.findMany({
        where: { letter: { letterNumber: number } },
      });
      expect(files.map((file) => file.format)).toEqual([pdf ? 'PDF' : 'DOCX']);
      await expect(dialog.locator('#field-nomor_surat_custom')).toHaveCount(0);
    } finally {
      await prisma.$disconnect();
    }
  });

  test('surat siswa mandiri bisa dikoreksi admin dari arsip dan tetap punya versi awal', async ({
    page,
  }) => {
    test.setTimeout(150000);
    const who = 'Pemohon Uji ' + Date.now();
    await page.goto('/');
    await page.getByRole('tab', { name: /Siswa/ }).click();
    await page.getByRole('button', { name: /Surat Izin Tidak Masuk/ }).click();
    await page.getByRole('button', { name: 'Lanjut ke Isi Identitas' }).click();
    await page.locator('#identity-0-nama').fill(who);
    await page.locator('#identity-0-nis').fill('56789');
    await page.locator('#identity-0-kelas').fill('XI A');
    await page.getByRole('button', { name: 'Lanjut ke Isi Detail' }).click();
    await page.locator('#field-nama_wali').fill('Wali Contoh');
    await page.locator('#field-tanggal_mulai').fill('2027-01-04');
    await page.locator('#field-tanggal_selesai').fill('2027-01-04');
    await page.locator('#field-keperluan').fill('Lomba kelas');
    const dialog = page.getByRole('dialog');
    await page.getByRole('button', { name: 'Buat Pratinjau Surat' }).click();
    await dialog.locator('#identity-0-kelas').fill('XI B');
    await dialog.getByRole('button', { name: 'Perbarui pratinjau' }).click();
    async function download() {
      const generated = page.waitForResponse('**/api/letters/generate');
      const downloaded = page.waitForEvent('download');
      await dialog.getByRole('button', { name: /Unduh Word/ }).click();
      await downloaded;
      await expect(dialog.getByText('Surat sudah diarsipkan')).toBeVisible();
      return (await generated).headers()['x-letter-id'];
    }
    const first = await download();
    await page.goto('/login');
    await page.locator('#username').fill(USERNAME);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/admin/arsip');
    await page.locator('a[href="/perbaiki/' + first + '"]').click();
    await expect(page.locator('#field-keperluan')).toHaveValue('Lomba kelas');
    const number = await page.locator('#field-nomor_surat_custom').inputValue();
    await page.locator('#field-keperluan').fill('Lomba sekolah');
    await page.getByRole('button', { name: 'Buat Pratinjau Surat' }).click();
    await expect(dialog.locator('#identity-0-kelas')).toHaveValue('XI B');
    const second = await download();
    expect(second).not.toBe(first);
    const db = new PrismaClient();
    try {
      const versions = await db.letter.findMany({
        where: { id: { in: [first, second] } },
        include: { files: true },
        orderBy: { createdAt: 'asc' },
      });
      expect(
        versions.map((v) => [v.letterNumber, v.purpose, v.files.length, v.revisionOfId]),
      ).toEqual([
        [number, 'Lomba kelas', 1, null],
        [number, 'Lomba sekolah', 1, first],
      ]);
    } finally {
      await db.$disconnect();
    }
    await page.goto('/admin/riwayat/' + first);
    await page.getByRole('link', { name: /Lihat hasil perbaikan/ }).click();
    await expect(page.getByRole('link', { name: /Lihat versi sebelumnya/ })).toHaveAttribute(
      'href',
      '/admin/riwayat/' + first,
    );
  });

  test('login staf membuka dashboard dan menu sesuai peran', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Username').fill(USERNAME);
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Masuk ke ruang kerja' }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible();

    await expect(page.getByRole('link', { name: /Buat surat/i })).toBeVisible();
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
