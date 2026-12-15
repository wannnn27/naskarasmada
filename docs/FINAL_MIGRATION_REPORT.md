# Laporan Akhir Migrasi E-Surat / SIPENA

Tanggal: 15 Desember 2026

Dokumen ini merangkum hasil migrasi aplikasi Flask lama (SIPENA / E-Surat SMAN 2
Wonosari) ke monorepo **React + TypeScript + Vite** (`apps/web`) dan
**NestJS + Prisma + PostgreSQL** (`apps/api`), sesuai [Audit Migrasi](MIGRATION_AUDIT.md).
Setelah seluruh verifikasi selesai, kode legacy Flask (`backend/`, `frontend/`,
`app.py`, `esurat.py`, `.venv`, dan konfigurasi Python/Vercel) telah dihapus. Data
privat legacy (master, runtime SQLite, source Excel, backup) dipindahkan ke
`legacy-data/` yang diabaikan Git agar tetap dapat dipakai untuk migrasi/provisioning.

**Semua status dan hasil di bawah ini berasal dari perintah yang benar-benar
dijalankan pada working tree ini.** Tidak ada klaim lulus untuk pengujian yang
tidak dieksekusi.

---

## 1. Ringkasan eksekutif

| Area | Status |
| --- | --- |
| Backend NestJS modular monolith + REST + Swagger + Prisma + PostgreSQL | **COMPLETED** |
| Frontend React + TypeScript + Vite + Tailwind + shadcn-style UI + Router + TanStack Query + RHF + Zod | **COMPLETED** |
| Preservasi fitur dan alur kerja legacy (wizard publik, riwayat, arsip, template, master data, pengguna, audit, dashboard, panduan, CSV) | **COMPLETED** |
| Pembuatan dokumen DOCX (Docxtemplater + PizZip), versi template terkunci, validasi field wajib | **COMPLETED** |
| Konversi PDF via LibreOffice headless | **PARTIALLY COMPLETED** — implementasi + kegagalan graceful (HTTP 503) terverifikasi; jalur sukses tidak dapat diuji karena LibreOffice tidak terpasang |
| Penyimpanan berkas privat di luar public + unduhan terautentikasi + validasi MIME/ukuran/isi + checksum SHA-256 | **COMPLETED** |
| Keamanan (Argon2id, RBAC, validasi input, rate limit, CORS allowlist, cookie/CSRF, audit log tanpa PII) | **COMPLETED** (rate limit terpasang; tidak ada test khusus 429, lihat §6) |
| Migrasi data legacy (riwayat surat, arsip BLOB, counter, template kustom) | **COMPLETED** untuk data yang tersedia — 9/9 riwayat, 6 nomor duplikat dipertahankan; 0 arsip/counter/template kustom karena memang kosong di legacy |
| Provisioning data master asli (50 guru, 750 murid, 146 kode arsip) | **PARTIALLY COMPLETED** — mekanisme impor terkendali tersedia dan teruji dengan fixture sintetis; data asli sengaja tidak dimasukkan ke DB pengembangan karena PII |
| Pengujian otomatis (Jest unit, Supertest integrasi, Vitest, Playwright E2E) | **COMPLETED** — 22 + 11 + 12 + 4 test lulus |
| Postman collection manual | **PARTIALLY COMPLETED** — koleksi siap dan JSON tervalidasi; eksekusi manual di aplikasi Postman belum dilakukan |
| Dokumentasi (audit, laporan akhir, README, deployment/backup/restore, API/Postman) | **COMPLETED** |
| Deployment HTTPS/Nginx nyata | **NOT COMPLETED** — konfigurasi dan prosedur terdokumentasi; tidak ada server target untuk deployment |
| Review visual manual seluruh tata letak DOCX/PDF | **NOT COMPLETED** — verifikasi terbatas pada render sintetis, inspeksi struktur, dan unduhan biner |

---

## 2. Arsitektur hasil migrasi

```text
apps/
  api/     NestJS 11 (Express) + Prisma 6 + PostgreSQL
           modul: auth, users, employees, students, archive-codes,
                  letter-templates, letters, archives, audit-logs,
                  dashboard, public search, health
           storage privat: apps/api/var/storage (STORAGE_ROOT, diabaikan Git)
           Swagger/OpenAPI: /api/docs
           Jest unit + Supertest + ts-node scripts
  web/     React 19 + Vite 7 + Tailwind CSS 4 + React Router 7
           TanStack Query, React Hook Form + Zod, sonner, primitives UI sendiri
           Vitest + Testing Library, Playwright smoke E2E
legacy-data/   Data privat legacy (gitignored): master, runtime SQLite, source, backup
docs/      audit, laporan akhir, deployment, API/Postman, dokumen historis
```

Keputusan desain yang dipertahankan dari audit:

- Dua peran: `ADMIN` dan `OPERATOR` (pemetaan `admin`/`operator` legacy).
- Wizard publik tetap anonim secara default (`PUBLIC_LETTERS_ENABLED=1`), field
  internal `kode_arsip` dan `nomor_surat_custom` tidak diterima dari publik;
  kode arsip ditentukan server dari template.
- Format nomor `{kode}/{seq:03d}/{SUFFIX}/{tahun}`; counter transaksional per
  kode+tahun; nomor yang dibatalkan tidak dipakai ulang; nomor manual hanya ADMIN
  dan wajib unik.
- Idempotensi `requestId` + hash payload + versi template.
- Template memiliki versi immutable; surat lama mengunci `templateVersionId` dan
  berkas arsip tidak pernah ditimpa.
- `DELETE /letter-templates/:id` adalah nonaktifkan (soft deactivate), bukan hapus
  permanen, demi jejak audit.
- Generate publik mengembalikan biner DOCX/PDF dengan metadata di header
  `X-Letter-Id`, `X-Letter-Number`, `X-Letter-Status`; staf mengunduh ulang lewat
  arsip/riwayat.
- Autentikasi: JWT di cookie `httpOnly` + CSRF double-submit (dan Bearer untuk
  klien API); semua request non-GET berbasis cookie memerlukan `x-csrf-token`.
- PDF memakai LibreOffice headless terpisah dan opsional; tanpa LibreOffice API
  mengembalikan HTTP 503 dengan pesan jelas, DOCX tetap berfungsi.

---

## 3. Preservasi fitur

| Fitur legacy | Implementasi baru | Status |
| --- | --- | --- |
| Wizard publik 13 jenis surat, kategori Guru/Siswa/Umum | `apps/web/src/pages/public/*` + `/api/letters/types`, `/preview`, `/generate` | COMPLETED |
| Pencarian NIP/NIS/NISN tanpa membocorkan data sensitif | `/api/public/search` (field aman, rate limited) | COMPLETED |
| Penomoran otomatis + retry tabrakan + nomor manual admin | `NumberingService` + transaksi Prisma/advisory lock; diuji integrasi | COMPLETED |
| Riwayat, filter, pencarian, pagination, detail | `/api/letters/history*` + halaman Riwayat & Detail | COMPLETED |
| Pembatalan surat (admin) tanpa memakai ulang nomor | `POST /api/letters/history/:id/cancel` + dialog pembatalan | COMPLETED |
| Ekspor CSV dengan formula escaping | `/api/letters/history/export` + tombol ekspor | COMPLETED |
| Unduh ulang DOCX/PDF terautentikasi + SHA-256 | `/api/letters/:id/download`, `/api/archives/*` | COMPLETED |
| Master data guru, siswa, kode arsip | Tabel Prisma + CRUD admin + baca operator + halaman Master Data | COMPLETED |
| Template bawaan + unggah template kustom + versi | `LetterTemplate`/`LetterTemplateVersion`, konversi Jinja→Docxtemplater, upload tervalidasi | COMPLETED |
| Manajemen pengguna, reset password, wajib ganti password | `/api/users/*`, `/api/auth/change-password`, halaman Pengguna & Ubah Password | COMPLETED |
| Audit log aktivitas | `AuditLog` append-only + halaman Audit Logs | COMPLETED |
| Dashboard ringkasan | `/api/dashboard/overview` + halaman Dashboard | COMPLETED |
| Panduan penggunaan, halaman 404, identitas visual SIPENA | Halaman Panduan, NotFound, palet/logo/sidebar gradien | COMPLETED |
| Backup/restore | Prosedur `pg_dump`/`pg_restore` + arsip `STORAGE_ROOT` di `docs/DEPLOYMENT.md` | COMPLETED (dokumentasi; belum dijalankan pada server produksi) |

Di luar cakupan (sesuai instruksi): surat masuk, disposisi, e-signature,
auto-numbering di luar aturan yang ada, containerization/Docker.

---

## 4. Hasil verifikasi aktual

Semua perintah dijalankan pada 15 Desember 2026 dari root repo dengan PostgreSQL
18.6 sementara di `localhost:55432` (database `esurat`).

### 4.1 Lint

```text
npm run lint
```

- API: **0 errors, 0 warnings** (`consistent-type-imports` dinonaktifkan untuk
  `apps/api/src` karena NestJS DI/`emitDecoratorMetadata` memerlukan value import).
- Web: **0 errors, 0 warnings**.
- Exit code: `0`.

### 4.2 Build

```text
npm run build
```

- API: `nest build` berhasil.
- Web: `tsc -b && vite build` berhasil — 2506 modul, bundle JS 697.75 kB
  (gzip 206.53 kB), CSS 38.57 kB (gzip 7.71 kB).
- Peringatan non-fatal: anotasi `@__PURE__` pada pustaka `zod` yang tidak dapat
  ditafsirkan Rollup (komentar dihapus otomatis dari bundle).
- Exit code: `0`.

### 4.3 Unit & component test

```text
npm test
```

- API (Jest): **4 suites, 22 tests lulus** (`date.spec.ts`, `text.spec.ts`,
  `template-converter.spec.ts`, `numbering.service.spec.ts`).
- Web (Vitest): **3 files, 11 tests lulus** (`format.test.ts`, `api.test.ts`,
  `dynamic-fields.test.tsx`).
- Exit code: `0`.

### 4.4 Integration test API (Supertest)

```text
npm run test:e2e -w @esurat/api
```

- **1 suite, 12 tests lulus** (`test/app.e2e-spec.ts`):
  health, tipe surat publik tanpa field internal, penolakan tanpa CSRF, preview
  publik, generate DOCX + header metadata + idempotensi, penolakan `kodeArsip`
  publik, pencarian publik, riwayat 401 tanpa sesi, login admin, riwayat/detail/
  unduh DOCX/PDF 200-atau-503/batal/konflik nomor/CSV, pembatasan operator (403)
  dan master data read-only, validasi DTO, penegakan prefix rute.
- Exit code: `0`.

### 4.5 E2E web (Playwright)

```text
npm run test:e2e -w @esurat/web
```

- **4 tests lulus** di Chromium channel **Chrome sistem**:
  1. Halaman publik menampilkan wizard, template, kategori, tautan Masuk Staf, dan panduan.
  2. Pengguna publik membuat Surat Pengantar, melihat ringkasan, mengunduh DOCX,
     mendapat nomor `.../SMADA/...`, lalu klik PDF dan menerima pesan error PDF/LibreOffice.
  3. Login staf membuka Dashboard dan navigasi (Riwayat, Arsip, Template) serta halaman Riwayat.
  4. Login dengan kredensial salah menampilkan pesan kesalahan.
- Catatan: `npx playwright install chromium` gagal karena ruang disk C: hanya
  ~441 MB (`ENOSPC` saat menulis 314 MiB). Karena itu `playwright.config.ts`
  memakai `channel: 'chrome'` (dapat diubah lewat `E2E_BROWSER_CHANNEL=msedge`).
  Kegagalan unduh browser adalah batasan lingkungan, bukan kegagalan aplikasi.
- Smoke test publik membuat satu surat sungguhan di database uji per eksekusi;
  data akun uji dan audit log dibersihkan oleh global teardown.
- Exit code: `0`.

### 4.6 Seed sintetis

```text
npm run db:seed
```

- Idempoten: 13 template bawaan tidak berubah, 9 kode arsip, 6 pegawai sintetis,
  4 siswa sintetis, akun admin/operator sudah ada (dilewati).
- Fixture berasal dari `apps/api/prisma/fixtures/master`; seed menolak direktori
  `legacy-data/master` kecuali `ALLOW_REAL_MASTER_SEED=1`.
- Exit code: `0`.

### 4.7 Migrasi data legacy

```text
npm run db:migrate:legacy -- --sqlite "D:/personal/surat-app/Project_Skripsi/legacy-data/runtime/surat_smada.db"
npm run db:verify -- --sqlite "D:/personal/surat-app/Project_Skripsi/legacy-data/runtime/surat_smada.db"
```

- Sumber SQLite: 9 riwayat, 0 berkas arsip, 0 counter, 0 template kustom.
- Riwayat baru yang dimigrasikan pada eksekusi ulang: 0 (idempoten; 9 baris sudah
  dimigrasikan pada eksekusi `--apply` sebelumnya).
- Verifikasi (7 pemeriksaan **PASS**):
  - jumlah riwayat: PostgreSQL 9 baris, SQLite 9 baris;
  - nomor/status/tanggal seluruh baris cocok;
  - duplikat nomor lama dipertahankan (6 nomor ganda);
  - berkas arsip + checksum: 0 berkas terverifikasi;
  - counter nomor: 0 counter cocok;
  - template kustom: 0 template terverifikasi;
  - integritas counter baru: 1 baris counter tersedia.
- Exit code: `0`.

### 4.8 QA template DOCX

```text
npx ts-node --transpile-only scripts/qa-templates.ts   (cwd: apps/api)
```

- **13/13 template OK** dalam verifikasi render sintetis (variabel, personel,
  loop `penandatangan_id`/`people`).
- Exit code: `0`.

### 4.9 Swagger / OpenAPI

- `GET /api/docs` → HTTP 200 `text/html` (UI Swagger).
- `GET /api/docs-json` → HTTP 200 `application/json` (dokumen OpenAPI).
- Diverifikasi saat API berjalan di build terbaru.

### 4.10 Postman

- `docs/postman/SIPENA.postman_collection.json` lolos parsing JSON.
- Koleksi memuat folder Health/Publik, Auth & Sesi, Surat Staf & Arsip, Master
  Data/Template/Pengguna/Audit, script pre-request CSRF, dan test status/header.
- **Belum dieksekusi manual di aplikasi Postman** (tidak tersedia di lingkungan
  ini); alur yang sama sudah diverifikasi lewat Supertest dan Playwright.

---

## 5. Keamanan

| Kontrol | Implementasi | Bukti |
| --- | --- | --- |
| Hash password | Argon2id (`argon2`) | Unit/integration login, seed |
| Sesi | JWT cookie `httpOnly` `SameSite=Lax` (configurable `Secure`/`None`), rotasi `tokenVersion` | Login/me/logout, change password |
| CSRF | Double-submit cookie `esurat_csrf` + header `x-csrf-token`; Bearer dikecualikan | Test penolakan tanpa CSRF (403), semua request web mengirim CSRF |
| RBAC | `JwtAuthGuard` + `RolesGuard`, `@Public`/`@Roles`; ADMIN/OPERATOR | Uji 401 tanpa sesi dan 403 operator |
| Validasi input | `ValidationPipe` whitelist + forbidNonWhitelisted; regex field, tanggal, ID personel; batas panjang | DTO test, penolakan `kodeArsip` publik |
| Rate limiting | `@nestjs/throttler` global + batas khusus login/preview/generate/search | Terpasang di kode; tidak ada assertion 429 di suite |
| CORS | Allowlist `CORS_ORIGINS`; origin ditolak → 403 | Diuji tidak sengaja saat E2E dengan origin salah (sebelum perbaikan origin test) |
| Header keamanan | Helmet (CSP dimatikan agar Swagger tetap berfungsi), `X-Content-Type-Options`, frame deny via helmet/proxy | Konfigurasi `main.ts` |
| Upload template | Validasi DOCX (ZIP aman, tanpa makro/objek aktif/tautan eksternal), batas ukuran `MAX_TEMPLATE_MB`/20 MB, nama disanitasi | `template-converter.spec.ts`, QA 13 template |
| Penyimpanan privat | `StorageService` path di luar public, key acak, traversal ditolak, download hanya via endpoint ber-auth, checksum SHA-256 | Test unduhan arsip, migrasi checksum |
| Audit log | Append-only, metadata tanpa password/token/NIP/NIS lengkap | Implementasi + e2e pembersihan audit |
| Logging | Exception filter tidak mencatat body/credential; pesan error generik 500 | Inspeksi kode |
| Least privilege | Operator tidak dapat akses menu/endpoint admin (users, audit, template tulis, master tulis, arsip) | Uji 403 operator |
| HTTPS deployment | Panduan reverse proxy Nginx, `COOKIE_SECURE=1`, `TRUST_PROXY` | `docs/DEPLOYMENT.md` (belum dideploy) |

Catatan: password awal hasil seed hanya dicetak sekali dan wajib diganti pada
login pertama (`mustChangePassword`). Kredensial dev tidak disimpan di repo.

---

## 6. Batasan, penyimpangan, dan tindak lanjut

1. **PDF belum terverifikasi sukses.** LibreOffice tidak terpasang di lingkungan
   ini. Implementasi `PdfService` menjalankan `soffice --headless` dengan batas
   waktu, serta mengembalikan HTTP 503 dengan pesan jelas bila tidak tersedia.
   Respons 503 sudah diuji di API dan E2E; konversi PDF nyata perlu diuji sekali
   di server yang memiliki LibreOffice.
2. **Browser Playwright tidak terunduh** karena ruang disk C: terbatas. E2E
   berjalan memakai Chrome sistem (`channel: 'chrome'`). Di CI/server dengan
   ruang cukup, jalankan `npx playwright install chromium` lalu ubah channel atau
   biarkan default; `E2E_BROWSER_CHANNEL=msedge` juga didukung.
3. **Data master asli tidak dimigrasikan ke DB pengembangan** (50 guru, 750
   murid, 146 kode arsip) karena merupakan PII dan berada di direktori yang
   diabaikan Git. Data asli tetap utuh di `legacy-data/master`. Untuk produksi,
   gunakan jalur eksplisit `SEED_FIXTURE_DIR=... ALLOW_REAL_MASTER_SEED=1 npm run db:seed`
   (idempoten, upsert) atau input lewat UI/CRUD setelah backup. Langkah ini belum
   dijalankan/diverifikasi dengan data asli.
4. **Migrasi master data tidak termasuk `migrate-legacy.ts`**; skrip migrasi
   menangani riwayat surat, arsip BLOB, counter nomor, dan template kustom saja.
   Data master disediakan lewat seed terkendali/CRUD.
5. **Rate limit belum diuji eksplisit** (tidak ada test yang memicu HTTP 429).
   Konfigurasi `@Throttle` terpasang pada endpoint publik dan login.
6. **Eksekusi manual Postman belum dilakukan.** Koleksi siap diimpor dan
   didokumentasikan di `docs/API_POSTMAN.md`.
7. **Review visual DOCX/PDF** belum dilakukan pada dokumen hasil render nyata
   untuk seluruh 13 template. Render sintetis dan struktur loop lolos QA; tetap
   disarankan pemeriksaan visual sebelum produksi, terutama template multi-personel
   (`surat_tugas_guru`, `dispensasi_murid`, `surat_rekomendasi_murid`).
8. **Deployment belum dilakukan**; Nginx/HTTPS, `pm2`/service manager, backup
   terjadwal, dan uji restore berada di luar lingkungan ini dan dijelaskan di
   `docs/DEPLOYMENT.md`.
9. **Build web** menghasilkan satu bundle JS ~698 kB (di atas ambang peringatan
   Vite); tidak menghalangi fungsi. Code-splitting dapat dipertimbangkan nanti.
10. **Cluster PostgreSQL sementara** di port `55432` (`pg-esurat`) dipakai untuk
    pengujian dan dihentikan setelah verifikasi. Database produksi perlu
    PostgreSQL tersendiri dengan kredensial kuat.

---

## 7. Perubahan file utama

- Baru: `apps/api/` (seluruh backend NestJS, Prisma schema/migration/seed,
  scripts migrasi/verifikasi/QA, integration test, aset 13 template).
- Baru: `apps/web/` (seluruh frontend React, komponen UI, halaman publik/admin,
  unit/component test, Playwright config & smoke test).
- Baru: `.env.example`, `package.json`, `package-lock.json`, `eslint.config.mjs`.
- Baru: `docs/MIGRATION_AUDIT.md`, `docs/FINAL_MIGRATION_REPORT.md`,
  `docs/DEPLOYMENT.md`, `docs/API_POSTMAN.md`, `docs/postman/SIPENA.postman_collection.json`,
  `docs/LEGACY_FLASK_README.md`.
- Diubah: `README.md` (README Flask lama dipindahkan ke `docs/LEGACY_FLASK_README.md`),
  `.gitignore` (artefak build/test/penyimpanan privat monorepo).
- Dihapus setelah migrasi terverifikasi: seluruh kode Python/Flask (`app.py`,
  `esurat.py`, `backend/` kode, `frontend/`, `backend/tests`, `backend/supabase`,
  `backend/templates_surat` duplikat, `backend/scripts`), `.venv`, `__pycache__`,
  `requirements.txt`, `requirements-dev.txt`, `pyrefly.toml`, konfigurasi Vercel
  (`.vercel/`, `.vercelignore`, `vercel.json`, `.env.local`), `.vscode/mcp.json`
  Supabase lama, dan CI Python `.github/workflows/ci.yml`.
- Dipindahkan: fixture sintetis ke `apps/api/prisma/fixtures/master`; data privat
  legacy ke `legacy-data/` (`master/`, `runtime/`, `source/`, `backups/`), tetap
  diabaikan Git dan tidak dihapus.

Belum ada commit Git yang dibuat; seluruh perubahan masih di working tree.
