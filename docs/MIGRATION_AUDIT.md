# Audit Migrasi E-Surat / SIPENA

Tanggal audit: 15 Desember 2026
Ruang lingkup: seluruh codebase pada `D:\personal\surat-app\Project_Skripsi`
Status: audit kondisi aktual sebelum implementasi stack baru.

> Dokumen ini mencatat kondisi **saat ini** (Flask) dan menjadi dasar rencana migrasi.
> Legacy tidak dihapus. Implementasi baru berada di `apps/api` dan `apps/web`.

## 1. Ringkasan eksekutif

Aplikasi yang ada adalah **SIPENA**, aplikasi persuratan internal Tata Usaha
SMAN 2 Wonosari. Aplikasi sudah berjalan secara fungsional sebagai kandidat pilot:
pencarian NIP/NIS/NISN, pengisian template DOCX, penomoran otomatis, riwayat,
arsip dokumen, login staf, RBAC `admin`/`operator`, CSRF, rate limiting, dan
ekspor CSV. Fondasinya adalah **Flask + Jinja2 + vanilla JavaScript + SQLite/PostgreSQL
+ docxtpl + reportlab**.

Yang belum ada dan menjadi alasan migrasi:

- Tidak ada pemisahan API/frontend modern; UI dirender server-side dengan
  `app.js` ±70 KB dan `admin.css` ±59 KB.
- Master data guru/siswa disimpan sebagai JSON (atau satu kolom JSONB), bukan
  tabel relasional dengan constraint per field.
- Template kustom disimpan sebagai satu baris yang ditimpa; tidak ada riwayat
  versi template dan tidak ada penguncian versi pada dokumen yang sudah dibuat.
- Tidak ada tabel audit log tersendiri; audit hanya berupa kolom
  `created_by`/`created_by_role`/`cancelled_*` pada riwayat.
- File arsip disimpan sebagai BLOB di database, hanya satu format per surat.
- Tidak ada OpenAPI/Swagger, tidak ada integration test berbasis HTTP klien
  eksternal (test memakai Flask test client), tidak ada E2E browser.
- Tidak ada tabel user; akun staf berasal dari `users.json` atau environment.

## 2. Stack aktual

| Lapisan | Teknologi aktual | Bukti |
| --- | --- | --- |
| Bahasa backend | Python 3.11+ | `requirements.txt`, `README.md` |
| Web framework | Flask (factory `create_app`) | `backend/application.py` |
| Template UI | Jinja2 (`public/`, `admin/`, `shared/`) | `frontend/templates/**` |
| Frontend runtime | Vanilla JS + CSS | `frontend/static/app.js`, `admin.js`, `css/*.css` |
| Database | SQLite (lokal) / PostgreSQL (Supabase) | `backend/database.py`, `backend/supabase/migrations` |
| Akses DB | `sqlite3` + `psycopg`, SQL manual berparameter | `backend/repositories/*.py` |
| Dokumen | `docxtpl` (python-docx + Jinja2) | `backend/services/rendering_service.py` |
| PDF | `reportlab` dari DOCX, bukan LibreOffice | `backend/services/pdf_rendering.py` |
| Auth | Session cookie + CSRF token + `users.json`/env | `backend/security.py`, `backend/api/auth.py` |
| Hash password | Werkzeug `generate_password_hash` (scrypt default) | `backend/security.py` |
| Testing | `unittest`, Flask test client, fixture sintetis | `backend/tests/*.py` |
| Deployment | Waitress/Vercel + Supabase, Nginx/HTTPS manual | `app.py`, `vercel.json`, `docs/*` |
| Observability | Log aplikasi + kolom audit pada riwayat | `backend/application.py` |

Tidak ditemukan React, TypeScript, Vite, Tailwind, NestJS, Prisma, Swagger,
Playwright, Jest, atau Supertest pada codebase lama.

## 3. Struktur arsitektur aktual

```text
app.py                      entry point WSGI
esurat.py                   facade kompatibilitas import lama
backend/
  application.py            factory Flask, middleware, error handler
  api/                      public.py, admin.py, auth.py, system.py
  services/                 letter, master_data, template, rendering, pdf
  repositories/             letter, history, archive, template
  registry.py               13 jenis surat bawaan + kontrak field
  database.py               skema SQLite/PostgreSQL, counter, migrasi ringan
  security.py               session, CSRF, RBAC, rate limiter
  scripts/                  import Excel, backup, migrasi, QA DOCX
  supabase/migrations/      DDL PostgreSQL (schema esurat, RLS)
  templates_surat/          active/ (13 DOCX), legacy/ (18 DOCX), master/
  tests/                    unit + alur (Flask test client)
frontend/
  templates/                halaman Jinja publik/admin/shared
  static/                   app.js, admin.js, login.js, css, logo, fontawesome
docs/                       arsitektur, audit, panduan, checklist rilis
```

Pola yang sudah baik dan dipertahankan secara konseptual:

- Route hanya menangani HTTP; service menangani aturan bisnis; repository
  menangani SQL berparameter.
- Penomoran surat transaksional dan idempoten melalui `request_id`.
- Template DOCX divalidasi (struktur ZIP, macro/eksternal link, placeholder).
- Semua input dinormalisasi, dibatasi panjangnya, dan ditolak bila mengandung
  tag HTML/XML atau karakter kontrol.
- File arsip diverifikasi SHA-256 sebelum diunduh.
- Data operasional, backup, dan PII berada di luar Git.

## 4. Fitur yang sudah berjalan

| Fitur | Implementasi aktual | Status |
| --- | --- | --- |
| Login staf | `POST /admin/login`, session 8 jam, throttling per IP+user | Berjalan |
| Logout | `POST /logout`, hapus session | Berjalan |
| RBAC | `admin`, `operator`; route admin tertentu `@require_admin` | Berjalan |
| CSRF | Token session, retry sekali di browser | Berjalan |
| Pencarian guru | `GET /api/search?kategori=guru&q=`, indeks nama+NIP | Berjalan |
| Pencarian siswa | NIS/NISN/nama, indeks nama+NIS+NISN | Berjalan |
| Kalender 13 surat | `backend/registry.py` + `/api/fields/<jenis>` | Berjalan |
| Validasi field | Tipe date/select/text/textarea, required, max length, rentang tanggal | Berjalan |
| Penandatangan | Kepsek / pemohon / wali, data kepsek dari master | Berjalan |
| Preview | `POST /api/preview_render` (ringkasan tervalidasi) | Berjalan |
| Generate DOCX | `POST /generate`, docxtpl, cek placeholder tersisa | Berjalan |
| Generate PDF | `reportlab` dari DOCX | Berjalan |
| Nomor otomatis | `kode/seq/SMADA/tahun`, counter atomik | Berjalan |
| Nomor manual | Khusus admin, unik | Berjalan |
| Idempotensi | `request_id`, `payload_hash`, template hash, status | Berjalan |
| Riwayat | Filter q/status/jenis/operator/tanggal, pagination | Berjalan |
| Detail riwayat | Halaman detail + audit aktor | Berjalan |
| Pembatalan | Admin, alasan wajib, nomor tidak dipakai ulang | Berjalan |
| Ekspor CSV | Filter sama dengan riwayat, proteksi formula injection | Berjalan |
| Arsip digital | BLOB `arsip_surat`, admin-only, SHA-256 | Berjalan |
| Dashboard | Metrik, tren 30 hari, surat terbaru | Berjalan |
| Direktori master | Pencarian + pagination guru/siswa/kode arsip | Berjalan |
| Template kustom | Upload DOCX, validasi, aktivasi/nonaktivasi, unduh | Berjalan |
| Template bawaan | 13 DOCX aktif, hash diverifikasi saat generate | Berjalan |
| Rate limit | Login, pencarian, preview, generate | Berjalan |
| Header keamanan | CSP, X-Frame-Options, nosniff, Referrer-Policy | Berjalan |
| Backup/restore | Skrip backup + verifikator SHA-256/SQLite check | Berjalan |
| Migrasi Supabase | Schema `esurat`, RLS, role runtime | Berjalan |

## 5. Fitur belum selesai / bermasalah / risiko

| Temuan | Dampak | Rencana |
| --- | --- | --- |
| Master data JSON/JSONB, bukan tabel | Tidak ada FK/unique/index per kolom; sulit dikembangkan | Tabel `Employee`, `Student`, `ArchiveCode` |
| Template kustom ditimpa di tempat | Dokumen lama tidak terikat versi template | `LetterTemplateVersion` + pin versi pada `Letter` |
| Arsip hanya satu format | DOCX hilang bila yang diarsipkan PDF (atau sebaliknya) | `ArchiveFile` per format, DOCX kanonik + PDF opsional |
| BLOB di database | Backup/DB membengkak; streaming kurang efisien | Private storage abstraction + metadata DB |
| Tidak ada audit log terpisah | Aktivitas kritis (login, ubah master, unduh arsip) tidak terlacak | `AuditLog` append-only + service audit |
| Akun di file/env | Tidak ada manajemen user, reset password, nonaktifkan akun | Tabel `User`, CRUD admin, hash Argon2id/bcrypt |
| Nomor legacy duplikat | Tidak bisa unique global | `numberKey` unique hanya untuk nomor baru; nomor legacy dipertahankan |
| Tanggal legacy `DD-MM-YYYY HH:MM` | Parser Prisma/ISO gagal | Normalisasi di skrip migrasi |
| 9 riwayat tanpa `jenis_key`, 0 arsip, 0 counter | Data lama minim; counter harus diturunkan dari nomor | Backfill jenis dari label; derive counter dari nomor |
| PDF bergantung pada renderer reportlab khusus | Tidak portabel ke Node | LibreOffice headless (utama) + fallback Chromium opsional |
| Tidak ada Swagger/OpenAPI | Integrasi eksternal sulit | `@nestjs/swagger` di `/api/docs` |
| Test hanya `unittest` + Flask client | Tidak ada contract/E2E browser | Jest unit, Supertest e2e, Playwright |
| `app.js`/`admin.css` monolitik | Sulit dipelihara, bundle besar | React + Tailwind + komponen modular + code splitting |
| Data PII ada di working tree (gitignored) | Risiko bila ter-commit | Tidak disalin ke seed; migrasi hanya membaca path privat |

## 6. Struktur database aktual dan relasi

SQLite (`backend/database.py`, `PRAGMA user_version = 6`):

```text
riwayat_surat
  id PK, created_at, updated_at, jenis_surat, jenis_key, template, hash,
  payload_hash, nomor_surat, nama_pemohon, id_pemohon, kategori, keperluan,
  request_id, status (rendering|generated|failed|cancelled), error,
  created_by, created_by_role, cancelled_at, cancelled_by, cancel_reason
  UNIQUE(request_id) WHERE request_id IS NOT NULL
  UNIQUE(nomor_surat) WHERE request_id IS NOT NULL AND nomor_surat IS NOT NULL
  INDEX(status,updated_at), (created_at), datetime(created_at), (jenis_key),
        (created_by)

nomor_counter
  kode, tahun, last_seq (>0), updated_at
  PK(kode, tahun)

custom_templates
  key PK, label, description, category (guru|murid|umum),
  default_code, signer (kepsek|pemohon|wali),
  person_mode (none|single|multiple), max_people, fields_json,
  filename, content BLOB, sha256, active, created_at, updated_at, created_by

arsip_surat
  riwayat_id PK/FK -> riwayat_surat(id) ON DELETE CASCADE,
  filename, mimetype, content BLOB, sha256, created_at
```

PostgreSQL menambahkan `master_data(kind PK, payload JSONB, updated_at)` dan
schema privat `esurat`, RLS, serta role `esurat_runtime`.

Relasi aktual: `arsip_surat` 1—1 `riwayat_surat`. Tidak ada relasi eksplisit ke
guru/siswa/template; identitas disimpan sebagai teks (`id_pemohon`) dan template
hanya sebagai nama berkas + hash.

Data aktual pada working tree (15 Des 2026, hanya agregat):

- `guru.json`: 50 record, kunci `nip,nama,jabatan,golongan,ttl,status_pegawai,tmt_golongan,kedudukan`.
- `murid.json`: 750 record, kunci `nis,nisn,nama,kelas,jk,agama,mapel_pilihan`.
- `kode_arsip.json`: 146 record, kunci `kode,keterangan`.
- `surat_smada.db`: 9 `riwayat_surat` (semua `generated`, aktor `legacy`),
  0 `nomor_counter`, 0 `arsip_surat`, 0 `custom_templates`.
- Nomor legacy mengandung duplikasi (nomor yang sama pada beberapa record);
  ini harus dipertahankan, bukan dibersihkan.

## 7. Kontrak template dan penomoran

- 13 template aktif di `backend/templates_surat/active/`.
- Placeholder memakai sintaks Jinja/docxtpl: `{{ nama }}`, `{%tr for person in people %}`,
  `{%p if penandatangan_id %}`.
- Template multi-personel memakai loop baris tabel (`surat_tugas_guru`,
  `dispensasi_murid`, `surat_rekomendasi_murid`).
- Format nomor: `{kode_arsip}/{seq:03d}/{suffix}/{tahun}`, default suffix `SMADA`.
- Penandatangan: `kepsek` (dari master), `pemohon` (personel terpilih),
  `wali` (field `nama_wali`).
- Output: DOCX dan PDF; keduanya memakai nomor dan isi yang sama.

## 8. Dependency: dipertahankan, diganti, atau diperbarui

| Dependency lama | Keputusan | Alasan |
| --- | --- | --- |
| Flask, Jinja2 | Dipertahankan sebagai legacy | Rollback path; tidak dihapus sebelum verifikasi |
| `docxtpl` | Diganti Docxtemplater + PizZip | Target stack Node |
| `reportlab` PDF | Diganti LibreOffice headless / Chromium fallback | Target stack Node; layout lebih baik |
| `psycopg`/SQL manual | Diganti Prisma | Type-safety, migration, relasi |
| `sqlite3` | Hanya untuk skrip migrasi legacy | Sumber data lama |
| Werkzeug hash | Diganti Argon2id (fallback bcrypt) | Rekomendasi keamanan saat ini |
| `users.json` | Diganti tabel `User` | Manajemen akun & audit |
| Vanilla JS/CSS | Diganti React + TS + Tailwind + shadcn/ui | Maintainability & performa |
| `unittest` | Dipertahankan untuk legacy; baru Jest/Supertest/Playwright | Cakupan baru |
| Supabase migrations | Tidak dipakai ulang; skema baru via Prisma Migrate | Sumber kebenaran tunggal |

## 9. Pemetaan fitur lama ke arsitektur baru

| Fitur Saat Ini | Implementasi Lama | Target Implementasi | Risiko |
| --- | --- | --- | --- |
| Autentikasi | Session Flask + `users.json`/env | NestJS Auth (JWT httpOnly + CSRF), `User` | Sesi lama tidak kompatibel; staf login ulang |
| Otorisasi | `@require_staff`/`@require_admin` | `JwtAuthGuard` + `RolesGuard` (`ADMIN`,`OPERATOR`) | Salah konfigurasi guard = kebocoran; diuji e2e |
| Data pegawai | JSON/JSONB `guru`, indeks in-memory | `Employee` (NIP string unique, index nama) | NIP 18 digit/leading zero; validasi ketat |
| Data siswa | JSON/JSONB `murid` | `Student` (NIS/NISN string unique) | Duplikat NIS/NISN harus ditolak saat migrasi |
| Kode arsip | JSON `kode_arsip` | `ArchiveCode` (kode unique) | 146 kode; default template harus ada |
| Template surat | Berkas DOCX + tabel `custom_templates` | `LetterTemplate` + `LetterTemplateVersion` + storage | Konversi sintaks Jinja→Docxtemplater |
| Generate surat | docxtpl + reportlab | Docxtemplater + PizZip; PDF opsional | Layout tabel/loop harus diuji visual |
| Nomor surat | Counter SQL transaksional | `NumberCounter` + transaksi Prisma/advisory lock | Duplikasi legacy dipertahankan |
| Riwayat | `riwayat_surat` | `Letter` + relasi | 9 record legacy; parse tanggal non-ISO |
| Arsip | BLOB `arsip_surat` | `ArchiveFile` + private storage | 0 file lama; tidak ada kehilangan yang bisa dipulihkan |
| Audit | Kolom pada riwayat | `AuditLog` append-only | Metadata tidak boleh memuat NIP/NIS |
| Dashboard | Query agregat | `DashboardService` + endpoint | Konsistensi angka WIB |
| Ekspor CSV | `csv` Python | `CsvService` Node + formula escaping | CSV injection |
| Backup | Skrip Python SHA-256 | `pg_dump` + verifikasi + storage backup | Perlu prosedur restore baru |

## 10. Potensi risiko migrasi dan mitigasi

| Risiko | Tingkat | Mitigasi |
| --- | --- | --- |
| Kehilangan data riwayat | Tinggi | Backup wajib; migrasi idempoten `legacyRef`; verifikasi jumlah/checksum; legacy DB tidak dihapus |
| Template berubah dan dokumen lama berubah | Tinggi | Versi template immutable; `Letter.payloadSnapshot` + `templateVersionId`; arsip file tidak ditimpa |
| Loop tabel tidak ter-render | Tinggi | Konversi + unit test XML + uji visual DOCX hasil |
| Nomor ganda | Tinggi | `numberKey` unik; counter atomik; advisory lock per `request_id` |
| NIP/NIS leading zero hilang | Sedang | Semua identifier `String`; validasi regex |
| PII bocor ke log | Tinggi | DTO log allowlist; audit metadata tanpa identifier; uji grep log |
| Sesi/cookie salah konfigurasi | Tinggi | HttpOnly, SameSite, Secure di produksi, CSRF double-submit, CORS allowlist |
| Path traversal upload/download | Tinggi | Storage key internal, validasi ZIP, tolak `..`, ekstensi/MIME/ukuran |
| PDF tidak tersedia | Sedang | Capability flag; DOCX tetap; LibreOffice didokumentasikan |
| Data PII masuk seed/test | Tinggi | Seed sintetis; migrasi hanya path privat; `.gitignore` diperluas |

## 11. Bukti audit

- `backend/registry.py` — 13 jenis surat dan kontrak field.
- `backend/application.py` — middleware, host separation, error handler.
- `backend/database.py` — skema SQLite/PostgreSQL, indeks, RLS.
- `backend/repositories/letter_repository.py` — reservasi nomor & idempotensi.
- `backend/repositories/history_repository.py` — filter, pagination, dashboard.
- `backend/services/letter_service.py` — validasi, konteks, penandatangan.
- `backend/services/master_data_service.py` — validasi master & template.
- `backend/services/template_service.py` — validasi upload DOCX.
- `backend/services/rendering_service.py` — render docxtpl + cek placeholder.
- `backend/services/pdf_rendering.py` — PDF reportlab.
- `backend/security.py` — session, CSRF, RBAC, rate limiter.
- `backend/tests/*.py` — 100+ assertion alur publik/TU/audit.
- `frontend/templates/**`, `frontend/static/**` — UI aktual.
- Query agregat SQLite/JSON dijalankan 15 Des 2026 (9 riwayat, 50 guru,
  750 murid, 146 kode arsip).
