# Panduan Deployment, Backup, dan Restore

Dokumen ini menjelaskan cara menjalankan SIPENA versi baru (NestJS + React +
PostgreSQL) di lingkungan produksi dengan HTTPS, serta prosedur backup/restore.

## 1. Komponen

| Komponen | Peran | Catatan |
| --- | --- | --- |
| `apps/api` (NestJS) | REST API + penyajian berkas privat + Swagger | Node.js >= 22.12, port default `3000` |
| `apps/web` (Vite build statis) | UI React | Hasil build di `apps/web/dist`, disajikan web server/Nginx |
| PostgreSQL 14+ | Database utama | Wajib persisten; migrasi via Prisma Migrate |
| `STORAGE_ROOT` | Penyimpanan privat DOCX/PDF/template | Harus di luar direktori publik web, persisten, backup terpisah |
| LibreOffice (opsional) | Konversi DOCX → PDF | Tanpa ini PDF mengembalikan HTTP 503 dengan pesan jelas |

## 2. Environment produksi

Buat `apps/api/.env` (jangan commit). Variabel penting:

```dotenv
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://esurat:PASSWORD_KUAT@127.0.0.1:5432/esurat?schema=public

# Wajib acak dan panjang (>= 32 karakter). Contoh pembuatan:
# node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=GANTI_DENGAN_SECRET_ACAK_PANJANG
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

PUBLIC_LETTERS_ENABLED=1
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

## 3. Build dan migrasi database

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
# atau: node apps/api/dist/main.js (dengan cwd apps/api agar .env terbaca)
```

Proses API memerlukan akses tulis ke `STORAGE_ROOT`. Aplikasi melakukan validasi
environment saat startup dan gagal cepat bila konfigurasi wajib tidak valid.

## 4. Menyajikan frontend

`npm run build` menghasilkan `apps/web/dist`. Sajikan sebagai berkas statis melalui
Nginx (atau web server lain) dan proxy `/api` ke API, sehingga cookie sesi dan CSRF
berada pada origin yang sama.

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
Swagger (`/api/docs`) nonaktif secara default di produksi melalui `SWAGGER_ENABLED=0`.

## 5. LibreOffice (opsional)

PDF hanya dibuat bila LibreOffice tersedia. Pasang LibreOffice dan isi
`LIBREOFFICE_PATH` dengan path executable `soffice` (mis.
`/usr/bin/libreoffice` atau `C:\Program Files\LibreOffice\program\soffice.exe`).
Bila tidak tersedia atau konversi gagal, API mengembalikan HTTP 503 dengan pesan
yang dapat ditindaklanjuti dan DOCX tetap dapat diunduh. Konversi berjalan headless
dengan batas waktu dan direktori kerja sementara yang dibersihkan setelah selesai.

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
- **Kesehatan:** `GET /health` untuk health check load balancer/proses monitor.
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

Saat `SWAGGER_ENABLED=1`, dokumen OpenAPI tersedia di `/api/docs`. Autentikasi cookie
(`esurat_session`) dan Bearer didukung melalui tombol **Authorize**. Untuk klien API
eksternal:

1. `GET /api/auth/csrf` atau gunakan Bearer token dari sesi yang sah.
2. Sertakan header `x-csrf-token` yang sama dengan cookie `esurat_csrf` untuk request
   non-GET berbasis cookie.
3. Endpoint publik (`/api/letters/types`, `/api/letters/preview`,
   `/api/letters/generate`, `/api/public/search`, `/api/auth/csrf`, `/api/auth/login`)
   tetap memerlukan CSRF bila memakai cookie; klien Bearer dikecualikan dari CSRF.
