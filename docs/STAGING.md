# SIPENA · Staging dan penerimaan Tata Usaha

Pembaruan 17 Desember 2026. Staging lokal menggunakan build produksi, PostgreSQL 18 terpisah, LibreOffice 26.8.3.1 dan data sintetis. Keputusan produksi ditahan sampai pemeriksaan di infrastruktur sekolah dan UAT ditandatangani.

## Menjalankan staging lokal

Dari akar proyek dalam PowerShell gunakan perintah berikut sesuai kebutuhan.

| Perintah | Kegunaan |
| --- | --- |
| `./ops/staging.ps1 status` | Memeriksa HTTPS dengan sertifikat staging, halaman login, liveness dan readiness. |
| `./ops/staging.ps1 start` | Menjalankan kembali PostgreSQL, migrasi staging dan aplikasi. |
| `./ops/staging.ps1 restart` | Memuat build baru setelah `npm run build`. Memulai ulang gateway dan API saja jika PostgreSQL sudah aktif. |
| `./ops/staging.ps1 test` | Membuat delapan dokumen simulasi dan menjalankan uji beban. Tunggu lebih dari satu menit sebelum mengulang karena pembatasan laju. |
| `./ops/staging.ps1 uat` | Menguji Chrome dengan akun sementara, pergantian sandi, login, riwayat, Word dan pratinjau PDF. Jalankan setelah ada surat latihan. |
| `./ops/staging.ps1 stop` | Menghentikan gateway, API dan klaster PostgreSQL khusus staging. Jangan jalankan saat CI lokal memakai klaster ini. |

Pada mesin ini inisialisasi sudah dilakukan. Di mesin Windows baru, periksa lokasi PostgreSQL 18, OpenSSL dari Git for Windows, Chrome, Node dan LibreOffice di skrip. Jalankan npm ci, npm run prisma:generate, npm run build, lalu `./ops/staging.ps1 init` satu kali. Inisialisasi menolak direktori yang sudah ada. Periksa port 56484–56486. Hentikan staging sebelum mengganti dependensi atau membangun ulang aset. Jangan gunakan untuk data nyata.

Buka [login latihan](https://127.0.0.1:56486/login) di komputer yang menjalankan staging. Gateway hanya mendengarkan loopback. Sertifikat lokal ditandatangani sendiri, berlaku 30 hari dan tidak ditambahkan ke daftar tepercaya sistem. Bila browser menolak sertifikat, minta pengelola memverifikasi sertifikat dan menyediakan jalur HTTPS tepercaya sebelum memasukkan sandi. Jangan mematikan validasi TLS. Uji browser otomatis hanya mengenali kunci sertifikat staging tersebut.

Direktori privat `%LOCALAPPDATA%\SIPENA\Staging` berisi kunci, kredensial sementara, database dan log. Batasi ke pengguna Windows pemiliknya. Jangan bagikan folder ini. Pengelola membagikan akun uat_admin dan uat_operator dari akun-uat.txt satu per satu melalui kanal privat. Setiap pemegang akun mengganti sandi saat masuk pertama. Akun otomatis berawalan uji_ dan uat_check_ dinonaktifkan setelah tes. Pertahankan jejak audit selama periode evaluasi. Jangan memasukkan kredensial di formulir, tiket atau tangkapan layar.

## Sesi UAT

1. Koordinator membuka [lembar 28 skenario](UAT_TU.html) secara lokal dan menyiapkan dua profil browser, Word, pembaca PDF, printer, serta contoh 13 jenis surat. Gunakan halaman latihan dan pastikan nomor memakai UAT. Jangan kirim surat uji ke pihak luar.
2. Operator dan admin bekerja terpisah. Catat peran, perangkat, tanggal, versi dan hasil aktual. Bila kewenangan bocor, nomor ganda, identitas salah atau data asli muncul, hentikan sesi, catat waktu dan ID permintaan lalu eskalasikan ke pengelola.
3. Cetak contoh dengan dan tanpa NIP di perangkat sekolah, termasuk nama panjang dan banyak personel. Periksa tanda tangan dan pemisahan halaman. Hasil contoh sintetis satu halaman tidak menjamin semua isi nyata akan muat.
4. Ekspor CSV sebelum menutup tab, cetak hasil dan minta paraf. Tinjau masalah, ulangi skenario gagal atau terhambat dan simpan persetujuan tanpa data pribadi. Uji otomatis belum merupakan persetujuan TU.

## Beban, batas dan pemulihan

Uji HTTPS lokal memakai satu sesi operator sintetis. Setiap tingkat menjalankan 100 permintaan tersebar merata ke dashboard, riwayat, jenis surat dan sesi. Angka p95 mengukur respons lengkap. Ini uji singkat dengan jumlah permintaan bersamaan tertentu, bukan jumlah pengguna atau kapasitas harian. Ambang lokal untuk baca 2 detik, DOCX 8 detik, dan satu PDF 90 detik. Ambang perlu disepakati dengan sekolah.

| Permintaan bersamaan | p95 awal | p95 saat pengujian lain aktif |
| --- | ---: | ---: |
| 1 | 12 ms | 33 ms |
| 5 | 32 ms | 53 ms |
| 15 | 86 ms | 212 ms |

Dua putaran masing-masing menghasilkan delapan nomor berbeda dengan empat proses permintaan paralel. p95 DOCX 387 dan 786 ms. Dua unduhan PDF tunggal selesai dalam 15,6 dan 48,6 detik. Masing-masing putaran berhasil untuk 300 GET, delapan DOCX dan satu PDF. Saat simulasi Chrome dan tes Playwright dari instans berbeda berjalan bersamaan, dua konversi lain gagal dengan 503 atau batas waktu. Monitor mendeteksi kondisi lambat dan pemulihannya.

Aplikasi kini membatasi satu konversi aktif per proses. Permintaan DOCX identik berbagi hasil, dokumen berbeda saat sibuk mendapat 503. DOCX tetap dapat diambil dari riwayat. Ulangi PDF pada nomor yang sama. Skrip ops/load.mjs kini menguji empat permintaan PDF sekaligus untuk dua surat, memeriksa kesamaan byte dan membedakan respons sibuk yang diharapkan dari kesalahan konversi. Hindari pengujian konversi paralel dari beberapa instans di mesin ini. Sebelum menambah replika, sediakan kendali kapasitas bersama, uji beban berkelanjutan, simulasikan kegagalan dan ukur kapasitas PDF target. Satu proses tidak mengendalikan proses lainnya.

## Monitoring dan respons

- Gateway memeriksa tiga URL setiap 15 detik. Lebih dari 2 detik dianggap lambat. Tiga kegagalan beruntun memicu ALERT dan satu hasil normal memicu RECOVERED dalam alerts.ndjson. monitor.ndjson memuat waktu UTC, durasi, penghitung permintaan termasuk probe, 5xx, 429 dan respons lambat sejak restart. Berkas NDJSON bergulir pada 5 MiB. Pantau ruang disk log PostgreSQL dan API secara terpisah.
- Simulasi penghentian PostgreSQL lokal menghasilkan ALERT dan RECOVERED setelah server kembali. Kegagalan pada gateway atau host sendiri perlu dipantau dari luar. Tidak ada pesan yang dikirim ke pihak lain.
- Saat ada alarm, jalankan status, periksa gateway.log, error.log, postgres.log dan korelasikan ID permintaan tanpa menyalin data sensitif. Hentikan penerbitan bila integritas surat diragukan. Periksa database, ruang penyimpanan dan LibreOffice. Pulihkan layanan lalu verifikasi ulang kesehatan, nomor dan checksum sebelum membuka akses.
- Untuk target HTTPS yang dapat dijangkau oleh runner, tetapkan SIPENA_MONITOR_ORIGIN dan SIPENA_MONITOR_ENABLED=true di variabel repositori. Workflow monitor.yml memeriksa halaman dan API setiap 15 menit dengan tiga percobaan, tanpa kredensial staf. Jadwal GitHub dapat terlambat. Konfigurasikan penerima notifikasi, rotasi petugas dan pemantauan independen di infrastruktur tujuan. Simulasikan gangguan untuk membuktikan notifikasi benar-benar diterima.

## Hasil audit dan batas lingkungan

Audit npm dengan --omit=dev pada lockfile dan instalasi paket bersih melaporkan nol temuan. Audit penuh masih memuat 21 entri tingkat sedang yang berasal dari glob dan minimatch di alat pengembangan, tanpa temuan tinggi atau kritis. Jangan menyimpulkan aplikasi bebas risiko hanya dari hasil audit. Tinjau pembaruan rantai Jest dan Nest CLI dalam perubahan terpisah sebelum memaksa pergantian versi mayor. Uji ulang override deepmerge-ts, effect dan shell-quote setiap memperbarui Prisma atau alat build.

Aplikasi lokal memisahkan pengguna migrasi dari sipena_web untuk operasi data. Pengujian mencakup cookie Secure, HttpOnly, SameSite Strict, permintaan tanpa CSRF, layanan publik mati, akses anonim dan operator, pencabutan sesi dan validasi konfigurasi origin HTTPS. Belum mencakup pengujian penetrasi eksternal atau audit independen.

## CI dan aktivasi staging Linux

Verifikasi berjalan pada push, PR dan workflow_dispatch. Tahapannya mencakup instalasi terkunci, audit level tinggi, pemeriksaan kode, build, migrasi basis data sementara, dokumen, tes integrasi dan Chrome. Paket hanya berisi berkas yang diperlukan, tanpa rahasia, data master dan arsip pengguna. Gunakan `node ops/pack.mjs` setelah build untuk membuat arsip dan SHA-256 lokal.

Aktivasi jarak jauh belum dijalankan. Deployment produksi otomatis tidak tersedia. Persyaratan aktivasi staging berikut harus dipenuhi sebelum mengaktifkan variabelnya.

1. Repositori privat, cabang default terproteksi dan environment staging dengan peninjau wajib serta aturan cabang default. Batasi runner Linux khusus berlabel sipena-staging ke workflow tepercaya. Jangan izinkan kode PR berjalan pada host tersebut. Sediakan Node 24, npm, tar, sha256sum, flock, systemd user dan LibreOffice.
2. Siapkan akun layanan staging terpisah dan direktori $HOME/sipena-staging/releases. Tautan current harus mengarah ke rilis baik yang sudah diuji dalam releases, lengkap dengan ops/probe.mjs. Skrip tidak melakukan bootstrap server kosong. Konfigurasikan unit pengguna sipena-staging.service dengan WorkingDirectory menunjuk current/apps/api, menjalankan node dist/main.js dan EnvironmentFile privat di luar rilis. Pastikan runtime hanya memiliki hak akses data yang diperlukan. Jangan memakai superuser database.
3. Sajikan current/apps/web/dist melalui reverse proxy HTTPS dengan fallback index.html. Teruskan /api/, /health dan /health/ready ke API privat. Terapkan CSP termasuk frame-ancestors 'none' dan frame-src 'self' blob: untuk pratinjau. Izinkan waktu tunggu konversi lebih panjang dari 90 detik. Ikuti [panduan deployment](DEPLOYMENT.md).
4. Berikan akun deployment akses ke prisma.env berizin 0600 berisi DATABASE_URL dan DATABASE_URL_UNPOOLED staging dalam sintaks shell tepercaya. Pastikan backup database dan penyimpanan konsisten. Terapkan migrasi secara terpisah setelah review. Aktivasi memeriksa status migrasi dan tidak melakukan seed atau rollback skema.
5. Tetapkan SIPENA_ORIGIN di environment staging dan SIPENA_STAGE_ENABLED=true di variabel repositori. Jalankan workflow SIPENA dari cabang default dengan promote_staging. Periksa commit, hasil audit dan persetujuan. Skrip memverifikasi checksum, menginstal dependensi produksi, membangun Prisma Client, memeriksa skema, mengganti symlink dan memulai ulang layanan. Bila pemeriksaan gagal, skrip mencoba memulihkan symlink lama lalu memeriksa ulang layanan. Uji rollback riil dan kecocokan skema di host tujuan sebelum promosi.
6. Periksa [checklist rilis](RELEASE_CHECKLIST.md) termasuk DNS, sertifikat, cadangan, retensi, akses akun, insiden historis dan persetujuan sekolah. Tidak ada aktivasi produksi hanya berdasarkan hasil lokal.
