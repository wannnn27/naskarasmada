# Pengujian SIPENA

Gunakan PostgreSQL kosong dan STORAGE_ROOT khusus pengujian. Tes menulis akun, nomor, surat dan log. Jangan arahkan ke basis data operasional. Node.js minimal 22.12. Gunakan Chrome lokal atau pasang Chromium dengan npx playwright install chromium dan tetapkan E2E_BROWSER_CHANNEL=chromium.

## Tes terisolasi dengan Docker

Jalankan dari akar repositori di Linux dengan Bash, OpenSSL, Chrome lokal, Docker dan port 3000 serta 5173 yang kosong. Gunakan `docker pull postgres:15-alpine` jika image belum tersedia. Skrip memakai image lokal, membuat kredensial acak, menerapkan migrasi pada container baru di loopback dan memeriksa izin log audit. Saat proses berakhir, skrip menghentikan container dan membersihkan penyimpanan sementaranya.

```sh
npm ci
npm run prisma:generate
npm run build
bash ops/test-isolated.sh
```

Tetapkan `REQUIRE_PDF=1` untuk mewajibkan LibreOffice. Gunakan `E2E_BROWSER_CHANNEL=chromium` jika memakai Chromium Playwright.

## Tes dengan database khusus yang sudah disiapkan

1. Jalankan npm ci dari akar repositori. Isi DATABASE_URL dan DATABASE_URL_UNPOOLED untuk basis data uji yang sama, JWT_SECRET acak, SEED_ADMIN_PASSWORD serta SEED_OPERATOR_PASSWORD. Ekspor variabel ini ke proses shell agar tersedia bagi Prisma dan Playwright. Konfirmasikan basis data terisolasi dengan SIPENA_TEST_DB=1 di shell. Gunakan PUBLIC_LETTERS_ENABLED=1 untuk skenario publik, COOKIE_SECURE=0 hanya untuk HTTP loopback, CORS_ORIGINS=http://localhost:5173 dan NUMBER_SUFFIX=SMADA. Pastikan port 3000 dan 5173 kosong.
2. Jalankan npm run prisma:generate, npm run prisma:deploy dan npm run db:seed. Gunakan fixture sintetis bawaan. Jangan atur SEED_FIXTURE_DIR ke data sekolah.
3. Jalankan npm run lint, npm run typecheck, npm test dan npm run build. Hindari NODE_ENV=test ketika mengukur bundle produksi.
4. Jalankan npm run test:e2e. Supertest menggunakan PostgreSQL, lalu Playwright memulai API hasil build dan Vite. Beri jeda satu menit sebelum mengulang bila login dibatasi. REQUIRE_PDF=1 mewajibkan konversi berhasil. Workflow GitHub memasang LibreOffice untuk tahap ini.
5. Periksa kembali dengan PUBLIC_LETTERS_ENABLED=0 di staging. Pastikan pengunjung hanya melihat petunjuk layanan dan tidak bisa mengakses data personel. Uji kegagalan storage dan pemulihan database di lingkungan terpisah.
6. Hentikan layanan uji dan ikuti kebijakan pembersihan data uji. Jangan menyimpan trace browser yang mengandung cookie di repositori.

## Pemeriksaan dokumen dan antarmuka

- Dengan LIBREOFFICE_PATH sudah diatur, tetapkan REQUIRE_PDF=1 dan QA_OUTPUT ke direktori kosong di luar repositori. Jalankan `npm run qa:templates -w @esurat/api`. Harapkan 26 DOCX dan 26 PDF untuk 13 template, masing-masing dengan dan tanpa NIP penandatangan. Periksa hasil secara visual, khususnya kop, tanggal, orang kedua dalam tabel dan posisi tanda tangan. Tes bawaan memeriksa isi DOCX dan struktur dasar PDF. Pemeriksaan isi PDF memerlukan pembaca PDF terpisah.
- Untuk menguji respons 503, atur REQUIRE_PDF=0 dan LIBREOFFICE_PATH ke lokasi yang tidak ada di shell uji, lalu ulangi tes API. Kembalikan konfigurasi sebelum tes positif.
- Atur QA_CAPTURE ke lokasi privat bila perlu menyimpan tangkapan layar Playwright. Gunakan data sintetis saja. Pengujian axe otomatis melengkapi pemeriksaan manual dengan keyboard, pembaca layar dan perangkat TU.
