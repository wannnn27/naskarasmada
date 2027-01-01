// Run with a fresh Chromium profile against the public demo or a Pages preview.
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';
import { zipSync, strToU8 } from 'fflate';

const origin = new URL(process.argv[2]).origin;
const browser = await chromium.launch();
const page = await browser.newPage({
  acceptDownloads: true,
  viewport: { width: 1440, height: 1024 },
});
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => console.log(e.message.slice(0, 160)));
page.on('response', (r) => {
  if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
});
const click = (name, role = 'button') => page.getByRole(role, { name }).first().click();
const go = (path) => page.goto(origin + path, { waitUntil: 'domcontentloaded' });
const download = async () => {
  const event = page.waitForEvent('download');
  await click(/Unduh PDF/);
  const file = await event;
  assert.equal(await file.failure(), null);
  await page.getByRole('dialog').getByText('Surat sudah diarsipkan').waitFor();
};
try {
  await go('/');
  await click(/Guru & Staf/, 'tab');
  await click(/Surat Permohonan Izin/);
  await click(/Lanjut ke Isi Identitas/);
  await page.locator('#identity-0-nama').fill('Dewi Simulasi');
  await click(/Lanjut ke Isi Detail/);
  await click(/Buat Pratinjau Surat/);
  const dialog = page.getByRole('dialog');
  await dialog.locator('canvas').first().waitFor();
  await dialog.locator('#field-nomor_surat_custom').fill('TES/011/DEMO');
  await click(/Perbarui pratinjau/i);
  await download();
  console.log('Public form, PDF, edits and download OK');
  await click(/Lihat arsip saya/, 'link');
  await page.locator('article').filter({ hasText: 'TES/011/DEMO' }).waitFor();
  await click(/Coba perbaiki/, 'link');
  await click(/Masuk sebagai Admin/);
  await click(/Perbaiki surat/, 'link');
  await page.locator('#field-keperluan').waitFor();
  await page.reload();
  assert.equal(await page.locator('#field-nomor_surat_custom').inputValue(), 'TES/011/DEMO');
  await page.locator('#field-keperluan').fill('Revisi simulasi');
  await click(/Buat Pratinjau Surat/);
  await download();
  await go('/admin/arsip');
  await page.getByText('Versi lama', { exact: true }).waitFor();
  await page.getByText('Hasil revisi', { exact: true }).waitFor();
  console.log('TU dashboard, revision and original OK');
  await go('/');
  await click(/Surat Permohonan Izin/);
  await click(/Lanjut ke Cari Personel/);
  await page.getByLabel('Cari personel').fill('Bima');
  await click(/Bima Contoh/);
  await click(/Lanjut ke Isi Detail/);
  await click(/Buat Pratinjau Surat/);
  await download();
  console.log('TU staff selection and download OK');
  await go('/admin/template');
  await click(/Tambah Template/);
  const xml =
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Surat Kegiatan Simulasi</w:t></w:r></w:p><w:p><w:r><w:t>Yth. {{tu</w:t></w:r><w:r><w:t>juan}}</w:t></w:r></w:p></w:body></w:document>';
  await page.locator('#word').setInputFiles({
    name: 'contoh.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(zipSync({ 'word/document.xml': strToU8(xml) })),
  });
  await page.waitForFunction(
    () => document.querySelector('#name')?.value === 'Surat Kegiatan Simulasi',
  );
  await click(/Simpan dan terbitkan/);
  await page.getByText('Surat Kegiatan Simulasi', { exact: true }).waitFor();
  await click(/Keluar dari akun/);
  await click(/Surat Kegiatan Simulasi/);
  await click(/Lanjut ke Isi Detail/);
  await page.locator('#field-tujuan').fill('Peserta Contoh');
  await click(/Buat Pratinjau Surat/);
  await download();
  const visitor = await browser.newPage();
  await visitor.goto(origin);
  await visitor.getByRole('tab', { name: /Umum/ }).waitFor();
  assert.equal(await visitor.getByText('Surat Kegiatan Simulasi').count(), 0);
  await visitor.goto(origin + '/arsip');
  await visitor.getByText(/Belum ada surat yang diunduh/).waitFor();
  console.log('DOCX import, publishing, logout, public use and second visitor isolation OK');
} catch (error) {
  console.error(page.url(), (await page.locator('body').innerText()).slice(-600));
  throw error;
} finally {
  await browser.close();
}
