# SIPENA — E-Surat SMAN 2 Wonosari

SIPENA membantu Tata Usaha membuat, menomori, mengarsipkan, dan menelusuri surat. Sistem memakai React, Vite, NestJS, Prisma, dan PostgreSQL dalam satu monorepo npm. Tersedia 13 template DOCX bawaan, versi template kustom, konversi PDF, dan ekspor CSV.

[Audit keamanan dan pembersihan](docs/SECURITY_AUDIT.md) · [Arsitektur](docs/ARCHITECTURE.md) · [API dan Postman](docs/API_POSTMAN.md) · [Pengujian](docs/TESTING.md) · [Deployment dan backup](docs/DEPLOYMENT.md) · [Staging, monitoring dan rilis](docs/STAGING.md) · [Formulir latihan Tata Usaha](docs/UAT_TU.html)

## Menjalankan secara lokal

Siapkan Node.js ≥ 22.12, npm, dan PostgreSQL ≥ 14 dengan database pengembangan kosong. LibreOffice bersifat opsional untuk konversi PDF. Jalankan perintah dari akar repositori.

1. Pasang dependensi dengan `npm ci`. Untuk instalasi baru, salin `.env.example` ke `apps/api/.env` dengan `cp -n .env.example apps/api/.env` atau `Copy-Item .env.example apps/api/.env` di PowerShell jika file tujuan belum ada.
2. Isi `DATABASE_URL` dan `DATABASE_URL_UNPOOLED`. Keduanya boleh sama untuk PostgreSQL lokal. Buat `JWT_SECRET` acak minimal 32 karakter dengan `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.
3. Tetapkan `SEED_ADMIN_PASSWORD` dan `SEED_OPERATOR_PASSWORD` yang berbeda, masing-masing 12–128 karakter dengan huruf dan angka. Seed memakai data sintetis dari `apps/api/prisma/fixtures/master`. Hindari data sekolah asli selama pengembangan.
4. Siapkan skema dan jalankan aplikasi.

```sh
npm run prisma:generate
npm run prisma:deploy
npm run db:seed
npm run dev
```

Buka [web lokal](http://localhost:5173). Vite meneruskan `/api` ke port 3000. Masuk sebagai `admin` atau `operator`, ganti password awal, lalu hapus variabel password seed dari lingkungan. Gunakan `npm run prisma:migrate` saat mengembangkan perubahan skema. Dokumentasi Swagger tersedia di `/api/docs` dengan `SWAGGER_ENABLED=1` di luar produksi.

## Struktur repositori

```text
apps/api/
  prisma/                 skema, migrasi, seed dan fixture sintetis
  assets/templates/       template DOCX bawaan
  scripts/                migrasi, verifikasi Neon dan pemeriksaan template
  src/config/             environment, CORS, Helmet dan middleware HTTP
  src/common/             guard, filter, validasi, CSRF dan utilitas HTTP
  src/database/           PrismaService
  src/storage/            penyimpanan privat
  src/modules/<fitur>/    controller, service, module, dto/ dan tes unit
  test/                   tes integrasi Supertest
apps/web/
  src/pages/              public, auth dan admin
  src/components/         komponen bersama, layout dan UI
  src/lib/                klien API, tipe, format dan query
  src/providers/          sesi dan TanStack Query
  src/test/               konfigurasi Vitest
  e2e/                    Playwright
ops/                      staging, monitoring, paket rilis dan tes terisolasi
docs/                     panduan, audit dan laporan migrasi
legacy-data/              data privat lokal yang diabaikan Git
```

## Akses dan penerbitan

- Staf dapat menelusuri personel lewat modul `staff-search`, membuat surat, melihat riwayat dan mengunduh dokumen. Admin mengelola pengguna, master, versi template, pembatalan, arsip dan log audit.
- Modul `letters` memeriksa `requestId`, isi surat dan versi template sebelum mengalokasikan nomor `{kode}/{urut:3}/{NUMBER_SUFFIX}/{tahun}`. Nomor yang dibatalkan tetap terpakai. Admin dapat memasukkan nomor manual unik.
- Sesi menggunakan JWT dalam cookie HttpOnly. Ambil token CSRF lewat `GET /api/auth/csrf` lalu kirim dalam header `x-csrf-token` untuk operasi tulis. Gunakan token baru dari hasil login. Password disimpan dengan Argon2id.
- Layanan publik mati secara default. `PUBLIC_LETTERS_ENABLED=1` hanya membuka pembuatan surat umum tanpa personel. Simpan arsip di `STORAGE_ROOT` privat. API memeriksa SHA-256 saat unduhan.

## Pemeriksaan dan rilis

| Perintah | Fungsi |
| --- | --- |
| `npm run lint` dan `npm run typecheck` | ESLint dan TypeScript kedua workspace |
| `npm test` | Jest API dan Vitest web |
| `npm run qa:templates -w @esurat/api` | Render sintetis semua template bawaan |
| `npm run build` lalu `npm start` | Build kedua aplikasi dan jalankan API. Sajikan `apps/web/dist` lewat server web |
| `bash ops/test-isolated.sh` | Setelah build, jalankan Supertest dan Playwright dengan PostgreSQL sementara. Lihat [prasyarat](docs/TESTING.md) |
| `npm run verify:neon` | Uji opsional terhadap layanan eksternal di cabang Neon khusus pengujian. Skrip membuat akun dan surat sementara |

Konfigurasi Neon berada di `neon.ts` dan variabel `NEON_*`. Lihat [panduan deployment](docs/DEPLOYMENT.md) dan [daftar periksa rilis](docs/RELEASE_CHECKLIST.md).

## Migrasi data legacy

Script migrasi membaca database SQLite/PostgreSQL Flask lama secara read-only
(default dry-run) dan menyalin riwayat surat, berkas arsip BLOB, counter nomor, serta
template kustom ke skema baru. Nomor surat duplikat dari data lama dipertahankan
(`numberKey` dibiarkan kosong, sementara pengecekan nomor baru membandingkan `numberKey` dan
`letterNumber`). Operasi idempoten berdasarkan `legacyRef`.

```powershell
# Dry-run (default) — tampilkan rencana tanpa menulis ke database baru
npm run db:migrate:legacy -w @esurat/api -- --sqlite "C:/path/ke/esurat.sqlite3"

# Terapkan ke database baru (DATABASE_URL di apps/api/.env)
npm run db:migrate:legacy -w @esurat/api -- --sqlite "C:/path/ke/esurat.sqlite3" --apply

# Verifikasi hasil migrasi (jumlah, nomor, tanggal, duplikat, berkas, counter, template)
npm run db:verify -w @esurat/api
```

Lihat opsi lengkap dengan `npm run db:migrate:legacy -w @esurat/api -- --help`.

[Audit migrasi](docs/MIGRATION_AUDIT.md) · [Laporan akhir](docs/FINAL_MIGRATION_REPORT.md) · [Dokumentasi historis Flask](docs/LEGACY_FLASK_README.md)

## Lisensi

Internal SMAN 2 Wonosari — UNLICENSED.
