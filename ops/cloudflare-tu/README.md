# SIPENA privat untuk TU SMA Negeri 2 Wonosari

Paket ini memisahkan uji coba pemilik dari [demo portofolio](https://sipena-smada.pages.dev/).
Demo memakai Pages Functions dan D1. TU memakai Worker `sipena-tu-smada` dengan satu
Durable Object bernama `tu-private` yang menjalankan NestJS, React dan LibreOffice
dalam Cloudflare Containers. PostgreSQL khusus TU menyimpan data, templat dan berkas
surat. Jangan pasang kredensial TU pada proyek Pages.

**Status persiapan** — Konfigurasi belum diterbitkan. Belum ada akun TU nyata.
Langkah pemeriksaan lokal tidak mengaktifkan paket berbayar. Aktivasi memerlukan
persetujuan biaya [Cloudflare Containers](https://developers.cloudflare.com/containers/platform/pricing/),
PostgreSQL persisten, alamat surel pemilik dan izin deployment Worker serta container.
Gunakan data fiktif sampai uji penerimaan selesai.

## 1. Pemeriksaan lokal tanpa publikasi

Jalankan dari akar `Project_Skripsi` dengan Node.js 24 dan npm. Docker diperlukan
untuk pemeriksaan image. Jangan gunakan direktori berisi kredensial produksi untuk build.

```bash
npm ci
npm run prisma:generate
npm run build -w @esurat/api
VITE_API_URL=/api npm run build:tu -w @esurat/web
cd ops/cloudflare-tu
npm ci
npm test
npm run check:worker
npm run check
```

`check:worker` menjalankan Wrangler dengan `--dry-run --containers-rollout=none`.
`check` juga memeriksa build Docker lokal. Untuk memeriksa image secara langsung,
jalankan dari akar proyek dengan Docker BuildKit.

```bash
docker build --platform linux/amd64 -f ops/cloudflare-tu/Dockerfile -t sipena-tu:local .
```

Pastikan konteks build memakai `Dockerfile.dockerignore`. Periksa 13 templat
di `apps/api/assets/templates` sebelum rilis. Image tidak memerlukan data master,
backup, konfigurasi lokal atau arsip. Aplikasi berjalan sebagai pengguna `node`
di port 8080. Nest menyajikan hasil build TU dan API dari origin yang sama.
Worker menolak akses sebelum meneruskan permintaan ke container, termasuk akses
ke berkas statis dan pemeriksaan kesehatan. Container berhenti setelah 5 menit
tanpa aktivitas. Saat dimulai kembali, permintaan pertama menunggu Nest siap.

## 2. Persiapan database baru saat akan mengaktifkan TU

Gunakan proyek PostgreSQL khusus TU dengan TLS, backup terjadwal dan uji pemulihan.
Untuk pengujian gunakan database terpisah yang dapat dibuang. Pastikan shell
tidak mewarisi variabel database pengembangan. Pasok nilai dari pengelola rahasia
ke proses pemeliharaan saja. Jangan menulis nilainya di Git atau percakapan.

| Variabel pemeliharaan | Nilai |
| --- | --- |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Koneksi migrasi dan koneksi langsung ke database TU yang sama |
| `TU_ORIGIN` | Origin HTTPS aplikasi privat tanpa path atau garis miring akhir |
| `JWT_SECRET` | Rahasia acak khusus TU minimal 32 karakter |
| `SEED_ADMIN_USERNAME` | Nama pengguna pemilik, default `admin` |
| `SEED_ADMIN_PASSWORD` | Kata sandi awal acak 16–128 karakter dengan huruf dan angka |

Hanya pada instalasi baru, jalankan dari akar proyek setelah build. Verifikasi
host dan nama database terlebih dahulu. Skrip menolak instalasi yang sudah punya
akun, surat, kode arsip atau data orang.

```bash
(
  set -eu
  : "${DATABASE_URL:?}" "${DATABASE_URL_UNPOOLED:?}" "${TU_ORIGIN:?}" "${JWT_SECRET:?}" "${SEED_ADMIN_PASSWORD:?}"
  export SIPENA_ISOLATED=1 NODE_ENV=production STORAGE_DRIVER=postgres
  export PUBLIC_LETTERS_ENABLED=0 COOKIE_SECURE=1 SWAGGER_ENABLED=0
  export WEB_ORIGIN="$TU_ORIGIN" CORS_ORIGINS="$TU_ORIGIN"
  npm run prisma:deploy
  node ops/cloudflare-tu/bootstrap.cjs
)
```

Bootstrap memuat templat bawaan, kode arsip dasarnya dan satu admin yang wajib
mengganti kata sandi. Jangan jalankan `db:seed` atau impor data legacy untuk uji
pemilik. Bila bootstrap terputus, periksa hasilnya sebelum melanjutkan. Untuk
pembaruan berikutnya jalankan migrasi setelah backup tanpa mengulang bootstrap.

Siapkan akun runtime terpisah dengan hak terbatas. Tinjau
[contoh izin PostgreSQL](../runtime-role.sql) untuk database khusus TU.
Skrip contoh membuat atau mengganti kata sandi role `sipena_web` dari
`WEB_PASSWORD`. Pastikan nama role tersebut tidak dipakai layanan lain.
Terapkan kembali izin yang diperlukan setelah perubahan tabel. Simpan hanya
koneksi runtime di Worker. Koneksi migrasi dan kata sandi awal tetap di luar Worker.

## 3. Aktivasi setelah persetujuan biaya

1. Periksa [prasyarat Containers](https://developers.cloudflare.com/containers/get-started/)
   dan hak deployment Cloudflare pada akun tujuan. Gunakan host Worker privat
   yang berbeda dari domain demo. Konfigurasi menonaktifkan URL preview.
2. Dari `ops/cloudflare-tu`, jalankan `npm run deploy` setelah persetujuan.
   Pada instalasi pertama tanpa konfigurasi Access, Worker mengembalikan 403.
3. Lindungi seluruh hostname Worker di Cloudflare Access. Gunakan satu kebijakan
   Allow dengan satu alamat email pemilik dan autentikasi email OTP atau penyedia
   identitas yang disetujui. Hilangkan aturan Bypass dan akses umum. Salin
   audience aplikasi serta nama tim. Worker turut [memverifikasi JWT Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/).
4. Isi setiap nilai dengan `npx wrangler secret put NAMA_VARIABEL` dari direktori
   yang sama. Masukkan nilainya melalui prompt. Pastikan origin sama persis
   dengan hostname yang dilindungi dan nilai saat bootstrap.

| Nama di Worker | Nilai |
| --- | --- |
| `TU_ORIGIN` | Origin HTTPS privat, misalnya `https://sipena-tu-smada.<subdomain>.workers.dev` |
| `ACCESS_TEAM` | Nama tim sebelum `.cloudflareaccess.com` |
| `ACCESS_AUD` | Audience aplikasi Access khusus TU |
| `OWNER_EMAIL` | Satu alamat email pemilik yang sama dengan kebijakan Access |
| `TU_DATABASE_URL` | URL PostgreSQL TLS akun runtime TU |
| `TU_JWT_SECRET` | Rahasia JWT aplikasi TU |

Image dipilih ketika container mulai. Setelah pembaruan image atau rotasi
rahasia, biarkan instance lama berhenti tanpa trafik dan verifikasi versi
yang berjalan sebelum membuka akses kembali. Lihat [siklus hidup container dengan Durable Object](https://developers.cloudflare.com/containers/guides/migrate-to-durable-object-scheduling-policy/).

## 4. Uji penerimaan dan serah terima

- Dari profil browser lain, pastikan pengunjung anonim dan email lain tidak
  dapat membaca halaman, `/health/ready` atau `/api/archives`.
- Lewati Access sebagai pemilik. Periksa `/health/ready`, masuk ke SIPENA,
  ganti kata sandi awal lalu masuk kembali. Tambahkan satu pegawai fiktif aktif
  dengan jabatan Kepala Sekolah untuk uji tanda tangan.
- Buat surat pengantar, koreksi nomornya dan perbarui pratinjau. Bandingkan
  kop, margin, tabel dan tanda tangan pada PDF. Pastikan Arsip hanya berisi
  berkas yang dikonfirmasi. Riwayat mencatat permintaan unduhan secara terpisah.
  Browser mengonfirmasi setelah menerima berkas dan memulai unduhan. Aplikasi
  tidak dapat memeriksa hasil dialog simpan perangkat.
- Setelah container berhenti dan dimulai lagi, unduh ulang PDF dari Arsip.
  Uji DOCX secara terpisah. Pastikan data TU tidak muncul di demo.
- Uji pemulihan backup sebelum menerima data asli. Untuk penyerahan ke satu
  penanggung jawab TU, buat akun SIPENA miliknya, ganti email pada kebijakan
  Access dan `OWNER_EMAIL`, cabut sesi lama dan nonaktifkan akun uji setelah
  admin baru berhasil masuk. Untuk beberapa petugas, perluas pemeriksaan email
  di Worker dan kebijakan Access secara bersamaan. Beri tiap petugas akun sendiri.
