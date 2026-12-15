# SIPENA — E-Surat SMAN 2 Wonosari

Sistem informasi persuratan otomatis Tata Usaha SMAN 2 Wonosari. Versi 2.0 adalah
migrasi penuh dari aplikasi Flask lama ke monorepo **React + TypeScript + Vite**
(`apps/web`) dan **NestJS + Prisma + PostgreSQL** (`apps/api`), dengan tetap
mempertahankan seluruh fitur, aturan penomoran, keamanan, dan identitas UI SIPENA.

Kode Flask lama (`backend/`, `frontend/`, `app.py`, `esurat.py`, `.venv`, dan
konfigurasi Python/Vercel) telah dihapus setelah migrasi diverifikasi. Data privat
legacy (master, runtime SQLite, source Excel, backup) dipindahkan ke `legacy-data/`
yang diabaikan Git. Seluruh pengembangan baru berada di `apps/`.

Dokumen terkait:

- [Audit Migrasi](docs/MIGRATION_AUDIT.md) — kondisi legacy sebelum migrasi.
- [Laporan Akhir Migrasi](docs/FINAL_MIGRATION_REPORT.md) — status implementasi, bukti verifikasi, dan batasan.
- [Panduan Deployment, Backup & Restore](docs/DEPLOYMENT.md) — HTTPS, environment, PostgreSQL, penyimpanan privat, LibreOffice.
- [Dokumentasi API & Postman](docs/API_POSTMAN.md) — Swagger/OpenAPI dan koleksi uji manual Postman.
- [README Flask lama](docs/LEGACY_FLASK_README.md) — dokumentasi historis aplikasi sebelum migrasi.

## Cakupan fitur

- Wizard publik pembuatan surat (default tanpa login): pilih kategori/template, pilih
  personel resmi (guru/staf atau siswa), isi field dinamis, ringkasan, lalu unduh.
- 13 template bawaan + template kustom DOCX dengan versi yang dikunci per surat
  (versi template historis tidak berubah saat template diperbarui).
- Penomoran otomatis transaksional `{kode}/{urut:3}/{NUMBER_SUFFIX}/{tahun}` dengan
  counter per kode+tahun; nomor surat yang dibatalkan tidak pernah dipakai ulang.
  Admin dapat memakai nomor manual unik.
- Idempotensi pembuatan surat melalui `requestId` + hash payload + versi template.
- Riwayat surat (filter, pencarian, detail, unduhan ulang DOCX/PDF, pembatalan oleh
  admin, ekspor CSV) untuk staf `ADMIN` dan `OPERATOR`.
- Arsip privat di luar direktori publik: berkas disimpan dengan nama acak, diunduh
  melalui endpoint terautentikasi, diverifikasi checksum SHA-256, dan setiap unduhan
  dicatat pada log audit.
- Data master guru/staf (NIP 18 digit), siswa (NIS/NISN), dan kode klasifikasi arsip.
  `ADMIN` dapat CRUD, `OPERATOR` hanya membaca.
- Manajemen pengguna (`ADMIN`): peran `ADMIN`/`OPERATOR`, aktif/nonaktif, reset
  password sementara, wajib ganti password pada login pertama.
- Log audit aktivitas keamanan dan operasional (tanpa password, token, atau NIP/NIS lengkap).
- Dashboard ringkasan, panduan penggunaan, halaman 404, dan tampilan responsif dengan
  identitas visual SIPENA (palet biru navy, sidebar gradien, logo SMADA).

## Arsitektur

```text
apps/
  api/                     NestJS 11 modular monolith + Prisma 6 + PostgreSQL
    prisma/                schema.prisma, migrations, seed.ts (fixture sintetis)
    scripts/               migrate-legacy.ts, verify-migration.ts, qa-templates.ts
    assets/templates/      13 DOCX bawaan
    src/modules/           auth, users, employees, students, archive-codes,
                           letter-templates, letters, archives, audit-logs,
                           dashboard, public search, health, neon
    src/storage/           abstraksi penyimpanan privat (filesystem)
    test/                  integration test Supertest
  web/                     React 19 + TypeScript + Vite 7 + Tailwind CSS 4
    src/components/ui/     primitif UI (button, card, dialog, table, dll.)
    src/pages/public/      wizard surat publik
    src/pages/admin/       dashboard, riwayat, arsip, template, master, pengguna, audit
    src/lib/               API client (CSRF), tipe DTO, format, query helper
    src/test/              setup Vitest
    e2e/                   smoke test Playwright
legacy-data/               Data privat legacy (gitignored, tidak dijalankan aplikasi)
docs/                      audit, laporan migrasi, deployment, dokumen historis
```

Backend memakai REST berprefix `/api`, dokumentasi OpenAPI/Swagger di `/api/docs`
(dapat dinonaktifkan dengan `SWAGGER_ENABLED=0`). Autentikasi memakai cookie sesi
`httpOnly` + CSRF double-submit cookie (`GET /api/auth/csrf` → header `x-csrf-token`),
atau Bearer token untuk klien API. Password di-hash dengan Argon2id.

## Prasyarat

- Node.js >= 22.12 dan npm (workspace monorepo).
- PostgreSQL 14+ (diuji dengan PostgreSQL 18).
- Opsional: LibreOffice 7+ untuk konversi PDF. Tanpa LibreOffice, DOCX tetap menjadi
  format utama dan permintaan PDF mengembalikan HTTP 503 dengan pesan yang jelas.

## Menjalankan secara lokal

```powershell
# 1. Install dependensi monorepo
npm install

# 2. Salin konfigurasi environment
Copy-Item .env.example apps/api/.env
#    Sesuaikan DATABASE_URL, JWT_SECRET (>= 32 karakter acak), dan variabel lain.

# 3. Siapkan database
npm run prisma:generate
npm run prisma:migrate          # prisma migrate dev (pengembangan)
# atau untuk database yang sudah ada: npm run prisma:deploy

# 4. Seed data sintetis + 13 template bawaan (idempoten)
npm run db:seed
#    Password awal admin/operator dicetak SEKALI di konsol dan wajib diganti saat login.

# 5. Jalankan API (port 3000) dan web (port 5173, proxy /api ke API)
npm run dev
```

Buka `http://localhost:5173`. Swagger tersedia di `http://localhost:3000/api/docs`.

> Seed hanya memakai fixture sintetis di `apps/api/prisma/fixtures/master` dan menolak
> direktori data master asli (`legacy-data/master`) kecuali `ALLOW_REAL_MASTER_SEED=1`
> diberikan secara sadar. Jangan pernah memakai data pribadi asli untuk development.

## Migrasi data legacy

Script migrasi membaca database SQLite/PostgreSQL Flask lama secara read-only
(default dry-run) dan menyalin riwayat surat, berkas arsip BLOB, counter nomor, serta
template kustom ke skema baru. Nomor surat duplikat dari data lama dipertahankan
(`numberKey` dibiarkan kosong; pengecekan nomor baru membandingkan `numberKey` dan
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

## Scripts

| Perintah | Kegunaan |
| --- | --- |
| `npm run dev` | API + web mode development bersamaan |
| `npm run build` | Build API (`nest build`) dan web (`tsc -b && vite build`) |
| `npm run start` | Jalankan API hasil build |
| `npm run test` | Unit test API (Jest) + unit/component test web (Vitest) |
| `npm run test:api` / `npm run test:web` | Test per paket |
| `npm run test:e2e` | Integration test API (Supertest) + smoke E2E web (Playwright) |
| `npm run lint` | ESLint untuk API dan web |
| `npm run db:seed` | Seed data sintetis + sinkronisasi template bawaan |
| `npm run db:migrate:legacy` | Migrasi data legacy (dry-run default) |
| `npm run db:verify` | Verifikasi hasil migrasi legacy |
| `npm run verify:neon` | Verifikasi end-to-end layanan Neon (Postgres, Auth, Functions, AI Gateway, Realtime) |

Integrasi Neon (opsional) dikonfigurasi lewat `neon.ts` dan variabel `NEON_*`.
Jalankan `neon deploy --env .env.local` lalu `neon env pull --file apps/api/.env`
untuk mengisi kredensial server; detail dan batasan (termasuk kredit AI Gateway
serta hosting backend NestJS) ada di `docs/DEPLOYMENT.md` bagian 2.1.

Test E2E web membutuhkan database PostgreSQL yang berisi seed (lihat
`docs/DEPLOYMENT.md` dan `apps/web/playwright.config.ts`). Integration test API
memakai database dari `apps/api/.env` dan membersihkan data uji setelah selesai.

## Keamanan ringkas

- Argon2id untuk password; sesi JWT di cookie `httpOnly` + CSRF double-submit.
- RBAC dua peran (`ADMIN`, `OPERATOR`) + akses publik terbatas pada wizard, pencarian
  personel (tanpa field sensitif), dan jenis surat aktif.
- Validasi DTO ketat (`whitelist`, `forbidNonWhitelisted`), validasi field dinamis,
  validasi berkas DOCX (ZIP aman, tanpa makro/objek aktif/tautan eksternal), batas
  ukuran unggahan, rate limiting pada endpoint publik/login.
- CORS allowlist, Helmet, `trust proxy`, cookie `secure` + `SameSite` untuk HTTPS.
- Field internal (`kode_arsip`, `nomor_surat_custom`) tidak pernah diterima dari publik;
  kode arsip ditentukan server dari template.
- Log audit tidak mencatat NIP/NIS lengkap, password, atau token.
- Penyimpanan berkas privat di luar direktori publik dengan nama acak dan verifikasi
  SHA-256 setiap unduhan.

## Lisensi

Internal SMAN 2 Wonosari — UNLICENSED.
