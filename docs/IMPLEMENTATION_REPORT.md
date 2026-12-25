# SIPENA · Verifikasi lokal 17 Desember 2026

Staging lokal tersedia. Lihat [hasil pengujian lanjutan](STAGING.md). Belum disetujui untuk produksi. Pemeriksaan dilakukan pada Windows dengan Node 25.9.0, PostgreSQL 18 lokal terpisah, data sintetis dan 13 template bawaan. Tidak ada migrasi skema baru atau deployment.

## Perubahan dan dampak

| Berkas utama | Perubahan |
| --- | --- |
| apps/api/src/common/guards/jwt-auth.guard.ts dan modules/auth/auth.service.ts | Pembatasan sesi password sementara, verifikasi versi akun dan pencabutan semua sesi saat logout. |
| apps/api/src/main.ts, config/env.validation.ts, modules/health/health.controller.ts | HOST loopback, Swagger opt-in, Helmet CSP, log permintaan, liveness dan readiness terpisah. |
| apps/api/prisma/seed.ts dan .env.example | Rahasia JWT wajib diisi. Password akun baru dari lingkungan tanpa dicetak ke konsol. |
| modules/letters/letters.service.ts, letter-context.service.ts dan pdf.service.ts | Kunci nomor lintas jenis, pemeriksaan status saat render, ekspor streaming, lookup massal dan profil LibreOffice terisolasi. |
| modules/archive-codes dan modules/letter-templates | Semua kode tersimpan bersifat tetap termasuk kode yang belum dipakai. Batas unggah mengikuti konfigurasi. Admin dapat memeriksa dan mengunduh versi terdahulu. |
| apps/web/src/app.tsx, providers/session.tsx dan lib/api.ts | Muat rute sesuai kebutuhan, tangani kegagalan render dan kedaluwarsa sesi termasuk unduhan. |
| apps/web/src/index.css, components dan pages | Navigasi dan fokus, tabel yang bisa digulir dengan keyboard, status aksesibel, dashboard harian, filter WIB, konfirmasi akses pengguna serta layanan umum tanpa pencarian master. |
| apps/api/test/app.e2e-spec.ts, apps/web/e2e/smoke.spec.ts dan .github/workflows/verify.yml | Pengujian integrasi dan browser, serta alur CI yang mensyaratkan PDF berhasil. |

## Perbaikan lanjutan

- Navigasi ponsel dapat dibuka dan ditutup dengan keyboard. Tabel menjadi daftar berlabel pada layar sempit. Dashboard mengarah ke filter harian, riwayat memiliki detail dan pratinjau PDF. Formulir surat, pencarian personel, arsip, master, pengguna, log dan panduan menyesuaikan konteks akses. Panduan publik menjelaskan cara menangani kegagalan unduhan setelah nomor terbit.
- Di apps/api/assets/templates, baris pembuka dan penutup pengulangan digabung ke baris data surat tugas guru, dispensasi dan rekomendasi siswa. Spasi surat tugas dirapatkan. Perubahan berlaku untuk versi baru. Seed melewati unggahan khusus, sinkronisasi manual oleh admin tetap dapat mengaktifkan versi bawaan. Cadangkan dan tinjau sebelum melakukan sinkronisasi.
- letter-templates.service.ts mengunci baris per template saat menulis versi. Storage memeriksa integritas arsip. pdf.service.ts menjalankan konversi langsung, memakai profil terpisah dan membatasi satu konversi per instans API setelah pengujian staging. Pemeriksaan versi sebelumnya pernah melewati batas 10 detik dan menghasilkan 503 meski LibreOffice terpasang.
- apps/api/scripts/qa-templates.ts memeriksa nama, tanggal, NIP, sisa tag, baris kosong, dan struktur dasar PDF. apps/web/e2e/layout.spec.ts dan axe-core menambah regresi aksesibilitas serta lebar halaman. Pemeriksaan TypeScript mencakup skrip browser melalui apps/web/tsconfig.e2e.json. Tes integrasi memerlukan persetujuan eksplisit basis data uji melalui SIPENA_TEST_DB=1.

## Bukti lokal

| Pemeriksaan | Hasil |
| --- | --- |
| Lint, TypeScript, git diff --check, build NestJS dan Vite | Lulus. Peringatan Rollup tentang anotasi Zod masih muncul. |
| Unit | API 25/25 dan web 12/12. |
| Supertest | 17/17 dengan PDF wajib berhasil. 17/17 pada pengujian terpisah tanpa executable LibreOffice. |
| Playwright | 9/9 di Chromium. Alur publik, login, sesi, menu, versi, filter, dialog dan pratinjau. |
| Responsif | 13 tampilan di 375, 768, 1280 dan 1440 piksel. Pemeriksaan lebar dokumen dan pemindaian axe WCAG 2.0/2.1 A dan AA pada 375 dan 1440. |
| Dokumen | 13 template dengan dan tanpa NIP. 26 DOCX dirender dan 26 PDF dikonversi memakai LibreOffice 26.8.3.1 di Windows. Pemeriksaan terpisah PDF.js menemukan satu halaman berisi teks per contoh, tanggal benar, NIP penandatangan sesuai dan tanpa sisa tag. |
| Mode produksi lokal | Readiness 200, 503 saat direktori penyimpanan diisolasi, lalu 200 setelah dipulihkan. Liveness tetap 200. CSP dan ID permintaan tersedia, Swagger 404, layanan publik dinonaktifkan dan pencarian anonim 401. |

Supertest mencakup tiga nomor otomatis paralel, benturan nomor manual dengan respons 201 dan 409, dua unggahan versi paralel dengan satu versi aktif, dokumen rusak dan terlalu besar, kontrol peran, reset akun, pembatasan login, logout lintas sesi dan ekspor 5.001 surat macet dengan satu header CSV.

Pemulihan menggunakan pg_dump dan pg_restore ke database terpisah, salinan penyimpanan privat, perbandingan jumlah baris dan penghitung serta SHA-256 berkas arsip dan kedua bentuk template. Percobaan dengan direktori arsip dari sesi uji berbeda terdeteksi gagal karena berkas hilang. Setelah memakai pasangan yang benar, semua 8 arsip dan 16 pasang berkas versi cocok. Pengujian alokasi di salinan menghasilkan 100 nomor berurutan dalam lima kelompok masing-masing 20 transaksi serentak dalam 82 ms pada pengukuran terakhir.

JavaScript awal Vite turun dari 697,75 menjadi 447,43 kB (35,9%). Gzip turun dari 206,53 menjadi 140,62 kB. Fase Vite 15,20 detik pada awal pekerjaan dan 11,59 detik saat build terakhir. Beban mesin dan cache berbeda. Ini bukan pengukuran waktu muat di perangkat pengguna.

## Keputusan rilis

Layak masuk staging terisolasi. CI GitHub belum dijalankan. Belum ada deployment atau perubahan database sekolah. Ikuti [deployment](DEPLOYMENT.md), [pengujian](TESTING.md) dan [checklist](RELEASE_CHECKLIST.md).

Sebelum produksi, lakukan UAT TU dengan Word dan printer sekolah, nama panjang serta daftar personel besar. Uji perangkat fisik dan pembaca layar. Verifikasi konfigurasi domain, TLS, cookie, rahasia, izin, pemantauan, alarm, retensi, status insiden privasi historis, rollback dan pemulihan pada infrastruktur tujuan. Ukur beban nyata dan waktu konversi, terutama saat beberapa PDF diminta bersamaan. Tes lokal tidak membuktikan kesesuaian WCAG penuh atau kapasitas produksi.

Pratinjau PDF tersedia untuk surat yang sudah terbit. Template per versi dapat diunduh untuk ditinjau di Word. Koreksi surat terbit tetap melalui pembatalan dan pengganti. Ekspor browser masih memakai Blob. CAPTCHA, alarm eksternal dan penghapusan audit otomatis belum diimplementasikan.
