# Panduan Deployment, Backup, dan Restore

Dokumen ini menjelaskan cara menjalankan SIPENA versi baru (NestJS + React +
PostgreSQL) di lingkungan produksi dengan HTTPS, serta prosedur backup/restore.

## Aplikasi privat TU di Cloudflare

Ikuti [panduan khusus TU](../ops/cloudflare-tu/README.md) untuk membuat paket
React, NestJS dan LibreOffice. Versi ini memerlukan PostgreSQL tersendiri dan
Cloudflare Access untuk satu pemilik saat uji coba. Jangan arahkan aplikasi
demo ke API atau database TU.

## Demo publik di Cloudflare Pages

[Demo SIPENA](https://sipena-smada.pages.dev/) dan [Demo Admin](https://sipena-smada.pages.dev/login)
menggunakan 13 templat bawaan dan identitas fiktif. API Pages Functions melayani
jalur `/api/*` dengan binding `DB` ke D1 `sipena-smada-demo`. Data contoh admin
tetap terpisah dari akun dan basis data sekolah. Gunakan hanya data fiktif.

Pada portal, pengunjung mengubah identitas contoh dan isian surat, lalu memeriksa
PDF sebelum mengunduh. Untuk mencoba peran TU di profil browser yang sama,
pilih **Demo Admin → Masuk sebagai Admin**. Dashboard menghitung surat dari
arsip sesi tersebut. Pilih **Perbaiki surat** untuk membuka isian sebelumnya.
Unduh hasil perbaikan untuk menambahkan revisi dan mempertahankan berkas asli.
Arsip sebelum pembaruan ini tetap dapat diunduh tanpa fitur revisi.

**Tambah Template** menyediakan contoh siap terbit dan impor teks DOCX lokal.
File asli tidak diunggah. Teks yang disetujui dikirim saat terbit. Demo memakai
kop standar dan maksimal 10 kolom tambahan dari penanda seperti `{{acara}}`.
Gambar, tabel, dan format dari DOCX tambahan tidak disalin. Setelah terbit,
keluar dari admin untuk mencoba templat dari portal publik di profil browser
yang sama. Setiap pengunjung dapat menambahkan hingga 5 templat dalam 24 jam.
Mode admin hanya simulasi. Seluruh data demo terikat ke cookie pengunjung.

Build membaca tata letak dan kop dari Word. Backend demo membuat PDF dengan
pdf-lib serta DOCX berdasarkan XML templat. Tata letak dapat berbeda dari
LibreOffice di server lokal. Nomor demo tidak mengalokasikan nomor resmi.

[Arsip saya](https://sipena-smada.pages.dev/arsip) dipisahkan dengan cookie
HttpOnly per profil browser. Pengguna perangkat bersama dalam profil yang sama
bisa melihat arsip tersebut. Pratinjau tidak menulis ke D1. Unduhan yang belum
dikonfirmasi kedaluwarsa setelah 15 menit. Browser mengonfirmasi setelah menerima
berkas dan memulai penyimpanan, tanpa mengetahui hasil dialog simpan di perangkat.
Berkas terkonfirmasi tersedia selama 24 jam. Baris kedaluwarsa dibersihkan saat
unduhan berikutnya. Batas demo 30 berkas per sesi dan 1.150 berkas seluruh demo.

Jalankan dari akar monorepo dengan Wrangler yang memiliki akses Pages dan D1.
Konfigurasi demo berada di `apps/web/cloudflare/wrangler.jsonc`. Skema awal
sudah diterapkan pada proyek SIPENA. Untuk database demo baru, sesuaikan ID
binding dan jalankan `npx wrangler@4 d1 execute DB --remote --file=schema.sql`
dari direktori tersebut.

```bash
npm run build:cloudflare -w @esurat/web
(cd apps/web/cloudflare && npx wrangler@4 pages deploy --branch=backend-demo)
node apps/web/cloudflare/check.mjs https://backend-demo.sipena-smada.pages.dev
node apps/web/cloudflare/check-browser.mjs https://backend-demo.sipena-smada.pages.dev
(cd apps/web/cloudflare && npx wrangler@4 pages deploy --branch=main)
```

Tes membuat sesi tersendiri dengan berkas contoh yang juga kedaluwarsa.
Build GitHub Pages tetap statis. Worker `naskarasmada` memiliki konfigurasi terpisah.

## 1. Komponen

| Komponen | Peran | Catatan |
| --- | --- | --- |
| `apps/api` (NestJS) | REST API + penyajian berkas privat + Swagger | Node.js >= 22.12, port default `3000` |
| `apps/web` (Vite build statis) | UI React | Hasil build di `apps/web/dist`, disajikan web server/Nginx |
| PostgreSQL 14+ | Database utama | Wajib persisten; migrasi via Prisma Migrate |
| `STORAGE_ROOT` | Penyimpanan privat DOCX/PDF/template | Harus di luar direktori publik web, persisten, backup terpisah |
| LibreOffice (opsional) | Konversi DOCX → PDF | Tanpa ini PDF mengembalikan HTTP 503 dengan pesan jelas |
| Neon (opsional) | Postgres terkelola, Neon Auth, AI Gateway, Functions, Realtime | Dikonfigurasi lewat `neon.ts` dan variabel `NEON_*`; API tetap memakai Prisma |

## 2. Environment produksi

Buat `apps/api/.env` (jangan commit). Variabel penting:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://esurat:PASSWORD_KUAT@127.0.0.1:5432/esurat?schema=public
DATABASE_URL_UNPOOLED=postgresql://esurat:PASSWORD_KUAT@127.0.0.1:5432/esurat?schema=public

# Wajib acak dan panjang (>= 32 karakter). Contoh pembuatan:
# node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=
SESSION_TTL_HOURS=8

# Wajib untuk HTTPS produksi:
COOKIE_SECURE=1
COOKIE_SAME_SITE=lax

# Origin publik yang melayani UI (allowlist CORS).
CORS_ORIGINS=https://esurat.sekolah.sch.id
WEB_ORIGIN=https://esurat.sekolah.sch.id

# Penyimpanan privat absolut, di luar direktori web publik.
STORAGE_ROOT=/var/lib/esurat/storage

MAX_TEMPLATE_MB=4
MAX_QUERY_LENGTH=100
NUMBER_SUFFIX=SMADA
SCHOOL_NAME=SMA Negeri 2 Wonosari
SCHOOL_ADDRESS=Wonosari, Gunungkidul, D.I. Yogyakarta
HEADMASTER_NIP=

HOST=127.0.0.1
PUBLIC_LETTERS_ENABLED=0
TRUST_PROXY=1
LIBREOFFICE_PATH=
SWAGGER_ENABLED=0
AUDIT_RETENTION_DAYS=730
```

Catatan:

- `COOKIE_SECURE=1` wajib saat diakses via HTTPS. Untuk `COOKIE_SAME_SITE`: gunakan
  `lax` bila UI dan API berada pada origin yang sama (disarankan, dilayani Nginx).
  Gunakan `none` hanya bila UI dan API benar-benar berbeda site dan keduanya HTTPS.
- `TRUST_PROXY=1` bila API berada di belakang satu reverse proxy (Nginx) agar
  `X-Forwarded-For` dan `X-Forwarded-Proto` dipercaya untuk IP audit dan cookie.
- `STORAGE_ROOT` harus dapat ditulis proses API dan tidak boleh berada di bawah root
  web server.
- Jangan pernah memakai secret contoh di atas.

### 2.1 Integrasi Neon (opsional)

Konfigurasi infrastruktur Neon berada di `neon.ts` (branch `production`, layanan
`auth`, `aiGateway`, `functions.hello`, dan preview `realtime`). CLI Neon mengisi
variabel lingkungan dari project tanpa perlu menempelkan secret ke repo:

```bash
npm i -g neon@latest
neon login
# Sekali saja untuk menautkan project/org/branch dan menulis neon.ts:
neon init -y --org-id <org-id> --project-id <project-id> \
  --branch production --services postgres,auth,ai-gateway,functions,realtime
# Deploy function + tarik variabel layanan ke .env.local:
neon deploy --env .env.local
# Salin variabel Neon ke apps/api/.env (atau arahkan --file ke file tersebut):
neon env pull --file apps/api/.env --services postgres,auth,ai-gateway,functions,realtime
```

Variabel server yang dibaca API (lihat `.env.example`):

```dotenv
DATABASE_URL=postgresql://...-pooler.../neondb?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://.../neondb?sslmode=require
NEON_BRANCH=production
NEON_BRANCH_ID=br-...
NEON_FUNCTION_HOST_SUFFIX=.compute.<region>.aws.neon.tech
NEON_FUNCTION_SLUG=hello
NEON_AUTH_BASE_URL=https://.../neondb/auth
NEON_AUTH_JWKS_URL=https://.../neondb/auth/.well-known/jwks.json
NEON_AI_GATEWAY_BASE_URL=https://...-api.ai.<region>.aws.neon.tech
NEON_AI_GATEWAY_TOKEN=...
NEON_REALTIME_URL=wss://.../
NEON_REALTIME_SECRET=...
```

Catatan wiring:

- **Postgres:** `DATABASE_URL` (pooler) dipakai Prisma saat runtime, sedangkan
  `DATABASE_URL_UNPOOLED` dipakai `directUrl` untuk migrasi/seed. Untuk PostgreSQL
  lokal isi keduanya dengan URL yang sama.
- **Auth:** login lokal NestJS (Argon2id + JWT cookie + CSRF) tetap menjadi jalur
  utama. Neon Auth diverifikasi oleh `POST /api/neon/auth/verify` (Bearer JWT, JWKS,
  issuer/audience), dan status layanannya diperiksa lewat `GET /api/neon/status`.
- **AI Gateway:** `POST /api/neon/ai/chat` (ADMIN/OPERATOR) memakai
  `gpt-5-mini` secara default. Akun Neon tanpa kartu/kredit AI Gateway akan
  menerima HTTP 503 dengan `details.reason = paid_plan_required`; selesaikan di
  halaman Billing Neon sebelum mengandalkan fitur ini.
- **Functions:** URL function dibentuk dari `NEON_BRANCH_ID`, `NEON_FUNCTION_SLUG`,
  dan `NEON_FUNCTION_HOST_SUFFIX` (function demo `hello` mengembalikan teks).
  Setelah mengubah `hello.ts`, deploy ulang dengan `neon deploy --env .env.local`.
- **Realtime:** `POST /api/neon/realtime/letters` (ADMIN/OPERATOR) mengeluarkan
  sealed query untuk daftar surat terbaru. Klien browser memakai
  `VITE_NEON_REALTIME_URL` + `@neon/realtime`; **secret Realtime tetap hanya di server**.
  Pastikan origin frontend diizinkan pada konfigurasi Realtime Neon.
- **Deploy backend:** Neon Functions bukan host untuk aplikasi NestJS penuh. API
  NestJS tetap perlu dijalankan di host Node (VPS/Render/Railway/Fly) dan
  `VITE_API_URL` frontend diarahkan ke URL publik backend tersebut.

Verifikasi end-to-end kelima layanan (membuat lalu membersihkan user/letter uji):

```bash
npm run verify:neon
# exit 0 = semua lulus; exit 2 = wiring OK tetapi AI Gateway terblokir billing
# (paid_plan_required); exit 1 = ada kegagalan lain.
```

## 3. Rilis produksi

Di mesin build, jalankan `npm ci` dan `npm run release`. Kirim hanya
`release/sipena.tar.gz` dan `release/sipena.tar.gz.sha256` ke server melalui
saluran tepercaya. Gunakan direktori rilis baru untuk setiap versi.

```bash
sha256sum -c sipena.tar.gz.sha256
mkdir sipena-baru && tar -xzf sipena.tar.gz -C sipena-baru
cd sipena-baru
npm ci --omit=dev
npm run prisma:generate
```

Sediakan konfigurasi produksi secara terpisah sesuai bagian 2. Cadangkan
database dan direktori penyimpanan sebelum menjalankan `npm run prisma:deploy`
dengan akun migrasi. Jalankan `npm start` dengan akun aplikasi lewat pengelola
proses. Pastikan `/health` dan `/health/ready` mengembalikan HTTP 200 sebelum
mengalihkan trafik. Hanya `apps/web/dist` yang boleh menjadi root web publik.

Arsip tidak memuat .env, data master, arsip surat, skrip seed, atau akun awal.
Untuk instalasi pertama, siapkan akun dan data dari lingkungan administrasi
terpisah sesuai [panduan data](DATA_PROVISIONING.md).

### Alternatif build dari repositori lengkap

```bash
npm ci
npm run prisma:generate
npm run build

# Terapkan migrasi Prisma yang sudah ada (produksi tidak memakai migrate dev)
npm run prisma:deploy

# Hanya untuk instalasi baru / lingkungan uji dengan data sintetis:
# npm run db:seed
```

Jalankan API:

```bash
npm run start
# atau: cd apps/api && node dist/main.js
```

Proses API memerlukan akses tulis ke `STORAGE_ROOT`. Aplikasi melakukan validasi
environment saat startup dan gagal cepat bila konfigurasi wajib tidak valid.

## 4. Menyajikan frontend

`npm run build` menghasilkan `apps/web/dist`. Sajikan sebagai berkas statis melalui
Nginx (atau web server lain) dan proxy `/api` ke API, sehingga cookie sesi dan CSRF
berada pada origin yang sama.

### Cloudflare Workers (static assets)

Konfigurasi Cloudflare ada di `apps/web/wrangler.jsonc` (`name: naskarasmada`,
aset `./dist`, fallback SPA). Isi `VITE_API_URL` dengan URL publik backend NestJS
(mis. `https://api.contoh.sekolah.id/api`) saat build, lalu deploy dari folder web:

```bash
npm run build -w @esurat/web
cd apps/web && npx wrangler deploy
```

Jangan menjalankan `wrangler deploy` dari root workspace. Tanpa `VITE_API_URL`,
frontend akan memanggil `/api` relatif terhadap domain Cloudflare dan gagal karena
backend NestJS tidak berjalan di sana.

Contoh blok Nginx:

```nginx
server {
    listen 443 ssl http2;
    server_name esurat.sekolah.sch.id;

    ssl_certificate     /etc/letsencrypt/live/esurat.sekolah.sch.id/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/esurat.sekolah.sch.id/privkey.pem;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options DENY always;

    root /var/www/esurat;
    index index.html;

    client_max_body_size 5m;

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
}

server {
    listen 80;
    server_name esurat.sekolah.sch.id;
    return 301 https://$host$request_uri;
}
```

Jangan mengekspos `STORAGE_ROOT`, `apps/api/.env`, atau direktori database ke web.
Swagger (`/api/docs`) selalu nonaktif di produksi. Tetapkan `SWAGGER_ENABLED=0`.

### Migrasi konfigurasi

Isi JWT_SECRET dari pengelola rahasia dengan nilai acak minimal 32 karakter. Rotasi mengakhiri sesi yang ada. Saat membuat akun pertama, sediakan SEED_ADMIN_PASSWORD dan SEED_OPERATOR_PASSWORD berbeda, minimal 12 karakter dengan huruf dan angka. Hapus dari lingkungan setelah seed. Akun yang sudah ada dilewati. Periksa override lama untuk Swagger dan layanan publik. Layanan mandiri untuk semua kategori aktif jika PUBLIC_LETTERS_ENABLED=1.

Host bawaan hanya loopback. Untuk kontainer, ikat HOST ke antarmuka privat yang dapat dijangkau proxy. Jangan publikasikan port API langsung. Gunakan origin eksplisit, sesuaikan TRUST_PROXY dengan jumlah hop, dan pasang CSP di server statis React juga. Gunakan pembatasan laju bersama di proxy saat ada beberapa proses.

## 5. LibreOffice (opsional)

Pasang `libreoffice-writer` dan font sekolah di Debian/Ubuntu, atau LibreOffice di Windows. Isi `LIBREOFFICE_PATH` dengan jalur executable, misalnya `/usr/bin/soffice` atau `C:/Program Files/LibreOffice/program/soffice.com`. Jalankan `soffice --version` sebagai akun layanan. Pastikan direktori sementara dapat ditulis. Setiap proses API memproses satu konversi pada satu waktu dengan profil terpisah dan batas 90 detik. Permintaan bersamaan dengan isi DOCX identik berbagi hasil konversi. Sesuaikan waktu tunggu proxy dan ukur kapasitas mesin staging.

Uji DOCX dan PDF di staging. Periksa ukuran kertas, font, kop dan tanda tangan. Jika konversi gagal atau penuh, API mengembalikan 503. Ambil DOCX dari riwayat dan coba lagi PDF pada nomor yang sama. Jangan terbitkan surat pengganti hanya karena konversi gagal.

Seed rutin melewati versi aktif hasil unggahan khusus. Sebelum memakai tombol sinkronisasi bawaan, bandingkan dan cadangkan versi aktif karena tindakan admin tersebut dapat memilih versi bawaan sebagai versi baru.

## 6. Backup

Backup rutin mencakup **tiga** hal: database PostgreSQL, direktori `STORAGE_ROOT`,
dan konfigurasi/secret (disimpan terenkripsi, akses terbatas).

### Database

```bash
# Format custom (direkomendasikan)
pg_dump --format=custom --no-owner --file=/backup/esurat-$(date +%F).dump "$DATABASE_URL"

# Verifikasi arsip dump dapat dibaca
pg_restore --list /backup/esurat-$(date +%F).dump > /dev/null
```

### Penyimpanan privat

```bash
tar -czf /backup/esurat-storage-$(date +%F).tar.gz -C /var/lib/esurat storage
```

Simpan backup di lokasi terpisah dari server aplikasi, terenkripsi, dengan retensi
yang ditetapkan sekolah. Uji restore secara berkala.

## 7. Restore

```bash
# 1. Hentikan proses API
# 2. Buat database bersih (atau kosongkan) lalu restore dump
createdb -h 127.0.0.1 -U postgres esurat
pg_restore --no-owner --dbname="$DATABASE_URL" /backup/esurat-YYYY-MM-DD.dump

# 3. Pulihkan penyimpanan privat ke STORAGE_ROOT
mkdir -p /var/lib/esurat
tar -xzf /backup/esurat-storage-YYYY-MM-DD.tar.gz -C /var/lib/esurat

# 4. Pastikan migrasi sudah sesuai (harus no-op bila dump dan kode seversi)
npm run prisma:deploy

# 5. Jalankan API dan lakukan smoke test:
#    - GET /health
#    - login staf
#    - buka riwayat & unduh satu arsip DOCX (checksum SHA-256 diverifikasi)
```

Catatan penting:

- Database dan `STORAGE_ROOT` harus dipulihkan dari titik waktu yang sama agar baris
  `ArchiveFile` cocok dengan berkas fisik.
- Jangan menjalankan `prisma migrate reset` di produksi.
- Setelah restore, periksa log audit dan minta pengguna mengganti password bila ada
  indikasi kompromi.

## 8. Operasional dan pemeliharaan

- **Rotasi log/audit:** `AUDIT_RETENTION_DAYS` (default 730) menjadi acuan retensi.
  Pembersihan log audit dilakukan terkendali oleh admin, bukan otomatis menghapus.
- **Kesehatan:** Gunakan GET /health untuk proses dan GET /health/ready untuk routing. Readiness menguji PostgreSQL dan akses storage, lalu mengembalikan 503 saat gagal. PDF opsional diuji terpisah. Pantau 503, lonjakan 429, latensi dan jumlah surat gagal. Cocokkan X-Request-Id dengan requestId di log tanpa mencatat isi surat.
- **Rate limit:** login dan endpoint publik dibatasi di aplikasi. Bila di belakang
  proxy, pastikan `TRUST_PROXY` benar agar pembatasan per IP klien bekerja.
- **Template surat:** unggah versi baru melalui menu Template Surat (ADMIN). Surat
  lama tetap memakai versi template yang dikunci saat dibuat; jangan menimpa berkas
  di `STORAGE_ROOT` secara manual.
- **Data master:** jangan pernah menjalankan seed data master asli untuk lingkungan
  pengembangan. Untuk produksi, isi data master melalui UI/CRUD atau impor terkendali
  yang telah disetujui sekolah. Skrip seed menyediakan jalur impor eksplisit dari
  direktori JSON privat (format `guru.json`, `murid.json`, `kode_arsip.json`):

  ```bash
  # Jalankan HANYA di server produksi/terkendali dengan backup terlebih dahulu.
  # Seed bersifat idempoten (upsert berdasarkan NIP/NIS/kode).
  SEED_FIXTURE_DIR=/var/lib/esurat/master ALLOW_REAL_MASTER_SEED=1 npm run db:seed
  ```

  Tanpa `ALLOW_REAL_MASTER_SEED=1`, seed menolak direktori
  `legacy-data/master` dan hanya memakai fixture sintetis di
  `apps/api/prisma/fixtures/master`.

## 9. Dokumentasi API (Swagger)

Di luar produksi, saat `SWAGGER_ENABLED=1`, dokumen OpenAPI tersedia di `/api/docs`. Autentikasi cookie
(`esurat_session`) dan Bearer didukung melalui tombol **Authorize**. Untuk klien API
eksternal:

1. `GET /api/auth/csrf` atau gunakan Bearer token dari sesi yang sah.
2. Sertakan header `x-csrf-token` yang sama dengan cookie `esurat_csrf` untuk request
   non-GET berbasis cookie.
3. Gunakan token CSRF baru setelah login. `/api/public/search` memerlukan sesi staf.
   `/api/letters/preview` dan `/api/letters/generate` hanya menerima pengguna anonim
   bila `PUBLIC_LETTERS_ENABLED=1`. Isian identitas publik memakai `manualPeople`, sedangkan pencarian data master hanya tersedia bagi staf. Permintaan tulis dengan Bearer
   lokal yang valid dikecualikan dari pemeriksaan CSRF.
