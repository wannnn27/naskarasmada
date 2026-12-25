# Audit keamanan dan pembersihan SIPENA

Tanggal pemeriksaan 17 Desember 2026. Cakupan meliputi kode NestJS, React, Prisma, skrip operasional, konfigurasi, dependensi npm, dan paket rilis lokal. Pemeriksaan menggabungkan tinjauan kode dengan tes otomatis memakai data sintetis dan PostgreSQL sementara. Audit ini tidak mencakup pengujian penetrasi, verifikasi server produksi, atau akses akun dan database Neon yang sebenarnya.

## Prioritas sebelum rilis

1. **Tinggi bila akun uji lama masih aktif.** Versi lama [verify-neon.ts](../apps/api/scripts/verify-neon.ts) di commit `5669ac7` memakai password tetap untuk admin sementara dan Neon Auth. Skrip kini membuat password acak berbeda, mencoba menonaktifkan admin lokal serta mencabut sesi sebelum menghapusnya, dan melaporkan kegagalan pembersihan. Password lama masih ada dalam riwayat Git. Di setiap lingkungan yang pernah menjalankan skrip, periksa akun `neon_verify_*` dan `neon-verify-*@example.test`. Nonaktifkan akun uji yang tertinggal, cabut sesi, periksa aktivitasnya dan ganti kredensial di tempat lain jika pernah digunakan ulang. Riwayat Git dan akun operasional tidak diubah oleh audit ini.
2. **Konfigurasi saat deployment.** Tinjau origin HTTPS, cookie aman, nilai `TRUST_PROXY`, kunci JWT acak dan izin direktori privat. Pertahankan `PUBLIC_LETTERS_ENABLED=0` kecuali penerbitan anonim telah disetujui. Verifikasi peran database aplikasi tidak dapat mengubah atau menghapus baris audit. Perubahan [skrip peran staging](../ops/runtime-role.sql) baru diuji pada database sementara. Skrip juga mengatur ulang password peran sehingga perlu diselaraskan dengan konfigurasi deployment.
3. **Dependensi pengembangan.** Saat pemeriksaan, `npm audit --omit=dev` melaporkan 0 kerentanan. Audit penuh melaporkan 21 temuan tingkat sedang, 0 tinggi dan 0 kritis. Jalur transitif mencakup `glob` dan `minimatch` melalui Jest, ts-jest dan Nest CLI. Hindari memproses masukan tak tepercaya dengan alat pengembangan. Uji pembaruan toolchain secara terpisah karena perbaikan otomatis paksa menyarankan perubahan versi mayor, termasuk penurunan versi Jest.

## Hasil menurut OWASP

Pemetaan mengikuti [OWASP Top 10 edisi 2025](https://owasp.org/Top10/2025/). Tabel membedakan kontrol yang sudah ada dari perubahan pada tahap ini.

| Kategori | Temuan dan tindakan |
| --- | --- |
| A01 Broken Access Control | Pencarian personel kini berada di [staff-search](../apps/api/src/modules/staff-search/), tetap di URL lama dan dibatasi pada ADMIN serta OPERATOR. Akses arsip, log, perubahan master dan kelola pengguna memerlukan ADMIN. Penerbitan anonim dibatasi pada surat umum tanpa personel. Kode arsip tidak dapat ditimpa oleh pemohon anonim. |
| A02 Security Misconfiguration | [Konfigurasi HTTP](../apps/api/src/config/configure-http.ts) dipakai bersama oleh aplikasi dan tes. Helmet, `no-store`, daftar origin CORS eksplisit, validasi HTTPS produksi dan cookie Secure diperiksa. Swagger selalu mati di produksi. Endpoint Neon dikonfigurasi melalui HTTPS atau WSS. |
| A03 Software Supply Chain Failures | Delapan dependensi langsung tanpa pemakai dikeluarkan dari web. API mendeklarasikan parser XML `saxes` secara langsung. Lockfile diselaraskan. Temuan audit npm untuk alat pengembangan masih terbuka. |
| A04 Cryptographic Failures | Argon2id dipertahankan. Skrip verifikasi tidak lagi memakai password tetap. Seed memerlukan dua password berbeda dari environment. Konfigurasi menolak kunci JWT pendek dan nilai bawaan yang diketahui. `.env` sudah diabaikan Git, contoh koneksi dikosongkan dan berkas kunci privat umum ditambahkan ke daftar abaikan. |
| A05 Injection | Tinjauan jalur SQL tidak menemukan input pengguna yang digabungkan ke teks query. Pemeriksaan tipe, panjang, format, parameter URL dan field dinamis diperketat. Eksekusi LibreOffice memakai `execFile` tanpa shell. Penanganan jalur file dan validasi XML diperkuat. |
| A06 Insecure Design | Batas jumlah personel dan field diterapkan sebelum pemrosesan. Definisi template membatasi nama field dan jenis personel. Penomoran tetap memakai transaksi, penguncian dan `requestId`. Kontrol akses dilakukan di server, termasuk saat fitur publik diaktifkan. |
| A07 Authentication Failures | [Guard JWT](../apps/api/src/common/guards/jwt-auth.guard.ts) membatasi algoritma ke HS256, memeriksa masa berlaku, identitas dan versi token. Peran dan status akun diperiksa di database. Token CSRF kini bertanda tangan HMAC, diikat ke sesi dan diganti setelah login. |
| A08 Software or Data Integrity Failures | [Pemeriksaan DOCX](../apps/api/src/modules/letter-templates/docx-archive.ts) dijalankan sebelum konversi. Pemeriksaan menolak entri duplikat, perjalanan keluar direktori, objek aktif, relasi eksternal dan ukuran ekstraksi yang tidak cocok. Verifikasi SHA-256 unduhan tetap berlaku. |
| A09 Security Logging and Alerting Failures | Log HTTP memakai ID permintaan dan pola rute sehingga parameter pribadi dan query tidak ikut dicetak. Skrip peran database mencabut UPDATE dan DELETE pada `AuditLog`. Alarm dan retensi pada lingkungan operasional masih perlu diverifikasi. |
| A10 Mishandling of Exceptional Conditions | [Filter kesalahan](../apps/api/src/common/filters/all-exceptions.filter.ts) menyembunyikan detail internal 5xx dan data mentah dari kesalahan parser. Respons 503 tertentu memakai pesan tetap. Detail kegagalan Neon, render, dan konversi tidak diteruskan ke pengguna. |

## Pemeriksaan teknis dan kompatibilitas

- **SQL.** Prisma ORM menangani operasi aplikasi. Penguncian, penomoran dan pemeriksaan kesehatan memakai tagged template Prisma. Kueri Neon memakai parameter terpisah, misalnya `LIMIT $1`. Pembaca SQLite memakai pernyataan tetap melalui `prepare`. ESLint melarang `$queryRawUnsafe`, `$executeRawUnsafe` dan `Prisma.raw`. Tes penomoran memeriksa pemisahan parameter sesuai [panduan pencegahan SQL injection](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html).
- **Input dan keluaran.** [Pipe global](../apps/api/src/common/pipes/request-validation.pipe.ts) menolak properti asing, objek bertingkat tak terduga, `null` eksplisit dan nilai di luar tipe DTO. Field surat divalidasi lagi berdasarkan template. Password tidak dinormalisasi. Gunakan teks biasa dan pertahankan escaping sesuai konteks saat merender. Lihat [panduan validasi input](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html). Klien harus menghilangkan properti opsional kosong, menggunakan `docx|pdf` untuk format dan `source|compiled` untuk jenis unduhan template.
- **Sesi.** Untuk operasi tulis berbasis cookie, ambil token dari `GET /api/auth/csrf` dan kirim di header `x-csrf-token`. Setelah login, gunakan token baru dari respons. Token CSRF lama perlu diperbarui saat rilis. Implementasi mengikuti pola [signed double-submit cookie](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html). Untuk matriks hak akses dan pengecualian Bearer, lihat [panduan API](API_POSTMAN.md).
- **Dokumen.** Ukuran unggahan bawaan 4 MiB, maksimal 1.000 entri dan 20 MiB hasil ekstraksi. XML harus UTF-8. DTD, entitas eksternal, macro, ActiveX, objek tertanam dan tag penyisipan XML mentah ditolak. Uji ulang template kustom sebelum rilis, terutama yang berisi hyperlink eksternal. Pemeriksaan ukuran memakai properti internal `_data` PizZip 3.3.0 sehingga perlu diuji ulang saat pembaruan. Validasi ini tidak mendeteksi semua malware. Batasi izin dan akses jaringan proses konversi sesuai [panduan unggahan berkas](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html).
- **Penyimpanan.** [StorageService](../apps/api/src/storage/storage.service.ts) memeriksa batas direktori dan symlink di bawah root sebelum membaca, menulis dan menghapus. Direktori dan berkas baru meminta mode 0700 dan 0600. Batasi hak tulis direktori induk dan penyimpanan ke akun layanan untuk mencegah pergantian jalur selama operasi. Izin lama tidak diubah otomatis.
- **Diagnostik.** Gunakan `X-Request-Id` untuk menelusuri kegagalan tanpa menyertakan token, stack trace atau payload ke respons. Lihat [panduan penanganan kesalahan](https://cheatsheetseries.owasp.org/cheatsheets/Error_Handling_Cheat_Sheet.html).

## Inventaris pembersihan

Penelusuran impor TypeScript, impor dinamis, referensi teks, konfigurasi dan skrip tidak menemukan file sumber atau aset utuh yang cukup aman untuk dihapus. Tidak ada file sumber penting yang dihapus atau dipindahkan. Pembersihan dilakukan pada simbol dan dependensi berikut.

| Lokasi | Perubahan dan alasan |
| --- | --- |
| [Manifest web](../apps/web/package.json) | Menghapus delapan dependensi langsung tanpa impor atau pemakaian konfigurasi, yaitu `@radix-ui/react-avatar`, `@radix-ui/react-checkbox`, `@radix-ui/react-dropdown-menu`, `@radix-ui/react-label`, `@radix-ui/react-popover`, `@radix-ui/react-select`, `@radix-ui/react-separator`, `@radix-ui/react-tooltip`. |
| [Lockfile](../package-lock.json) | Sembilan paket transitif ikut hilang karena tidak lagi dibutuhkan, yaitu `@floating-ui/core`, `@floating-ui/dom`, `@floating-ui/react-dom`, `@floating-ui/utils`, `@radix-ui/react-arrow`, `@radix-ui/react-menu`, `@radix-ui/react-popper`, `@radix-ui/react-use-size` dan `@radix-ui/react-visually-hidden`. |
| `apps/web/src/components/` | Menghapus ekspor tanpa pemakai berupa `CategoryBadge` dari `status-badges.tsx`, `DialogTrigger` dan `DialogClose` dari `ui/dialog.tsx`, `Skeleton` dari `ui/misc.tsx`, serta `CardDescription` dan `CardFooter` dari `ui/card.tsx`. Impor React yang tidak terpakai di `summary-dialog.tsx` juga dibersihkan. |
| `apps/api/src/common/`, `storage/`, modul autentikasi | Menghapus pengecekan CSRF ganda, dekorator `ClientIp`, properti konfigurasi yang tidak dibaca, `StorageService.exists`, formatter tanggal WIB tanpa pemanggil dan logger yang tidak dipakai. Metadata permintaan dan header unduhan memakai utilitas bersama. |
| Modul surat, arsip dan template | Menghapus `readCompiled`, `getAssetDefinitions`, `DocxStructureIssue`, `BUILTIN_TEMPLATE_KEYS` dan parameter `actorRole` yang tidak dibaca saat render. Menggabungkan tipe query arsip yang duplikat. Pencarian memakai kembali layanan pegawai dan murid sehingga kueri tidak diduplikasi di layanan surat. |

**Dipertahankan.** `hello.ts` dipakai oleh `neon.ts`, `ops/load.mjs` dipakai untuk uji beban, `apps/web/public/smada.png` dipakai UI, dan 13 template bawaan dipakai saat render. Fungsi `maskName`, `maskIdentifier` dan `escapeHtml` masih dirujuk tes. Paket `@neon/env`, `tsx`, `source-map-support` dan `@testing-library/dom` dipertahankan karena penggunaan CLI, tooling atau peer dependencies. Data privat, migrasi dan dokumen historis tetap di tempatnya.

## Struktur dan verifikasi

Struktur [monorepo](../README.md#struktur-repositori) mempertahankan kedua workspace dan URL klien. Di API, controller, service dan DTO dikelompokkan per fitur di `src/modules/`. Konfigurasi lintas aplikasi ada di `src/config/`, sedangkan `src/common/` memuat validasi, HTTP, guard dan CSRF. Akses Prisma dan penyimpanan tetap terpisah. Pemeriksaan TypeScript atas variabel dan parameter tak terpakai diaktifkan di kedua workspace.

| Pemeriksaan lokal | Hasil |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Lulus. Rollup menghapus dua anotasi optimisasi dari Zod saat build. |
| `npm test` | 40 tes Jest API dan 13 tes Vitest web lulus. |
| `REQUIRE_PDF=1 bash ops/test-isolated.sh` | 23 tes integrasi API dan 9 tes Playwright lulus dengan PostgreSQL 15 sementara. Izin tulis log audit diperiksa terpisah dengan `has_table_privilege`. |
| `REQUIRE_PDF=1 npm run qa:templates -w @esurat/api` | 13 dari 13 template bawaan berhasil dirender dengan data sintetis dan dikonversi ke PDF. |
| `node ops/pack.mjs` dengan direktori keluaran sementara | Arsip mencakup 13 DOCX. Nama entri tidak memuat `.env`, `.pem`, `.key`, `legacy-data`, direktori `var`, `neon.ts` atau source map. |

Total 85 tes lulus, di luar pemeriksaan template. Langkah reproduksi tersedia di [panduan pengujian](TESTING.md).
