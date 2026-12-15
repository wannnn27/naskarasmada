# Dokumentasi API & Uji Manual Postman

## Swagger / OpenAPI

Saat `SWAGGER_ENABLED=1` (default pengembangan), dokumentasi interaktif tersedia di:

- UI Swagger: `http://localhost:3000/api/docs`
- OpenAPI JSON: `http://localhost:3000/api/docs-json` (bila diaktifkan oleh konfigurasi Swagger)

Semua endpoint bisnis berprefix `/api`, kecuali `GET /health`. Autentikasi mendukung:

- **Cookie sesi** `esurat_session` (`httpOnly`) + CSRF double-submit: ambil token dari
  `GET /api/auth/csrf` (cookie `esurat_csrf`) lalu kirim header `x-csrf-token` pada
  request non-GET.
- **Bearer token** untuk klien API; request Bearer tidak memerlukan CSRF.

## Koleksi Postman

Berkas: [`docs/postman/SIPENA.postman_collection.json`](postman/SIPENA.postman_collection.json).

Cara pakai:

1. Import koleksi ke Postman.
2. Atur variabel koleksi `baseUrl` (default `http://localhost:3000`), `username`, dan
   `password`. Gunakan akun sintetis hasil seed atau akun uji, **jangan** simpan
   kredensial produksi di Postman.
3. Pastikan API berjalan dan database sudah dimigrasi + di-seed.
4. Jalankan folder **00 — Health & Publik** untuk memverifikasi endpoint publik.
5. Jalankan **01 — Auth & Sesi → Ambil CSRF token**, lalu **Login staf**. Cookie jar
   Postman menyimpan cookie sesi dan CSRF.
6. Jalankan folder lain sesuai peran akun (ADMIN vs OPERATOR). Script pre-request
   koleksi otomatis mengambil token CSRF untuk request non-GET.
7. Setiap request dilengkapi script test Postman (status kode, bentuk respons, header
   metadata unduhan, dan perilaku PDF 200/503).

Catatan penting:

- Generate publik mengembalikan **biner DOCX**, bukan JSON; metadata ada di header
  `X-Letter-Id`, `X-Letter-Number`, `X-Letter-Status`.
- Uji idempotensi: kirim ulang request *Generate surat publik (DOCX)* dengan
  `requestId` yang sama; server mengembalikan surat yang sama tanpa membuat nomor baru.
- Permintaan PDF akan mengembalikan `200 application/pdf` bila LibreOffice tersedia,
  atau `503` dengan pesan jelas bila tidak terpasang.
- Operasi tulis (POST/PATCH/DELETE) dan unggah template memerlukan peran yang sesuai;
  akun `OPERATOR` akan menerima `403` pada endpoint khusus ADMIN.
- Untuk unggah template kustom, gunakan berkas DOCX sintetis (jangan dokumen asli
  berisi data pribadi) dan pilih berkas pada field `file` di tab Body → form-data.

## Ringkasan endpoint utama

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/health` | Publik | Health check |
| GET | `/api/auth/csrf` | Publik | Ambil token CSRF |
| POST | `/api/auth/login` | Publik + CSRF | Login, set cookie sesi |
| POST | `/api/auth/logout` | Sesi + CSRF | Logout |
| GET | `/api/auth/me` | Sesi | Profil pengguna aktif |
| POST | `/api/auth/change-password` | Sesi + CSRF | Ganti password |
| GET | `/api/letters/types` | Publik | Template aktif (field internal disembunyikan) |
| POST | `/api/letters/preview` | Publik + CSRF | Ringkasan surat tanpa penomoran |
| POST | `/api/letters/generate` | Publik + CSRF | Buat surat, kembalikan DOCX/PDF |
| GET | `/api/public/search` | Publik | Cari guru/siswa dengan field aman |
| GET | `/api/letters/history` | ADMIN, OPERATOR | Riwayat + filter + paginasi |
| GET | `/api/letters/history/export` | ADMIN, OPERATOR | Ekspor CSV |
| GET | `/api/letters/history/:id` | ADMIN, OPERATOR | Detail surat |
| POST | `/api/letters/history/:id/cancel` | ADMIN | Batalkan surat |
| GET | `/api/letters/:id/download` | ADMIN, OPERATOR | Unduh ulang DOCX/PDF (SHA-256 diverifikasi) |
| GET | `/api/archives` | ADMIN, OPERATOR | Daftar arsip |
| GET | `/api/archives/:letterId/:format` | ADMIN, OPERATOR | Unduh arsip |
| GET/POST/PATCH/DELETE | `/api/employees`, `/api/students`, `/api/archive-codes` | Baca: staf; Tulis: ADMIN | Master data |
| GET | `/api/letter-templates`, `/:id`, `/:versionId/download` | ADMIN, OPERATOR | Template & unduhan versi |
| POST/PATCH/DELETE | `/api/letter-templates` | ADMIN | Unggah/ubah/nonaktifkan template |
| GET/POST/PATCH/DELETE | `/api/users` | ADMIN | Manajemen pengguna |
| GET | `/api/audit-logs`, `/api/dashboard/overview` | ADMIN | Audit & dashboard |
