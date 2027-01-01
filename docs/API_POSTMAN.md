# Dokumentasi API & Uji Manual Postman

## Swagger / OpenAPI

Di luar produksi, `SWAGGER_ENABLED=1` mengaktifkan dokumentasi interaktif berikut.

- UI Swagger: `http://localhost:3000/api/docs`
- OpenAPI JSON: `http://localhost:3000/api/docs-json` (bila diaktifkan oleh konfigurasi Swagger)

Semua endpoint bisnis berprefix `/api`, kecuali `GET /health` dan `GET /health/ready`. Autentikasi mendukung:

- **Cookie sesi** `esurat_session` (`httpOnly`) + CSRF double-submit: ambil token dari
  `GET /api/auth/csrf` (cookie `esurat_csrf`) lalu kirim header `x-csrf-token` pada
  request non-GET. Setelah login, gunakan token baru dari respons login karena tanda tangan CSRF terikat ke sesi.
- **Bearer token** untuk klien API; request Bearer tidak memerlukan CSRF.

## Koleksi Postman

Berkas: [`docs/postman/SIPENA.postman_collection.json`](postman/SIPENA.postman_collection.json).

Cara pakai:

1. Import koleksi ke Postman.
2. Atur `baseUrl` (default `http://localhost:3000`), `username` dan `password` sebagai nilai lokal. Gunakan akun sintetis. Hindari menyimpan atau mengekspor kredensial produksi di Postman.
3. Pastikan API berjalan dan database uji sudah dimigrasi serta diisi data sintetis. Untuk akun seed baru, ganti password awal lewat web sebelum menguji akses staf.
4. Jalankan folder **00 — Health & Publik** tanpa cookie sesi. Skenario penerbitan memerlukan `PUBLIC_LETTERS_ENABLED=1` di lingkungan uji. Pencarian personel harus ditolak dengan HTTP 401.
5. Jalankan **01 — Auth & Sesi → Ambil CSRF token**, lalu **Login staf**. Cookie jar
   Postman menyimpan cookie sesi dan CSRF.
6. Jalankan folder lain sesuai peran akun (ADMIN vs OPERATOR). Script pre-request
   koleksi otomatis mengambil token CSRF untuk request non-GET.
7. Periksa hasil tes Postman dan respons permintaan manual. Jalankan logout setelah skenario staf selesai.

Catatan penting:

- Generate publik mengembalikan **biner DOCX** dengan metadata di header
  `X-Letter-Id`, `X-Letter-Number`, `X-Letter-Status`, `X-Download-Receipt`.
- Pratinjau mengembalikan `pdfBase64` jika konversi berhasil. `document` memuat blok isi untuk pembaca layar dan tampilan teks cadangan. Untuk melihat nomor final setelah konfirmasi unduhan Word publik, kirim ulang isian yang sama ke endpoint pratinjau dengan `confirmedRequestId` berisi `requestId` unduhan. Gunakan hash draf awal untuk unduhan ulang publik.
- Setelah koreksi, ulangi pratinjau dan sertakan `previewHash` terbaru saat generate. Respons 409 karena perubahan data atau nomor memerlukan pratinjau baru.
- Setelah seluruh berkas diterima dan pengguna memulai penyimpanan, kirim `{"receipt":"<X-Download-Receipt>"}` ke `POST /api/letters/<X-Letter-Id>/confirm-download`. Respons 204 menandakan format tersebut sudah diarsipkan. Ulangi konfirmasi yang sama jika koneksi terputus.
- Uji idempotensi: kirim ulang request *Generate surat publik (DOCX)* dengan
  `requestId` yang sama; server mengembalikan surat yang sama tanpa membuat nomor baru.
- Permintaan PDF akan mengembalikan `200 application/pdf` bila LibreOffice tersedia,
  atau `503` dengan pesan jelas bila tidak terpasang.
- Operasi tulis (POST/PATCH/DELETE) dan unggah template memerlukan peran yang sesuai;
  akun `OPERATOR` akan menerima `403` pada endpoint khusus ADMIN.
- Untuk unggah template kustom, gunakan berkas DOCX sintetis (jangan dokumen asli
  berisi data pribadi) dan pilih berkas pada field `file` di tab Body → form-data.

## Ringkasan endpoint utama

| Metode | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/health` | Publik | Health check |
| GET | `/api/auth/csrf` | Publik | Ambil token CSRF |
| POST | `/api/auth/login` | Publik + CSRF | Login, set cookie sesi |
| POST | `/api/auth/logout` | CSRF | Hapus cookie dan cabut sesi jika masih aktif |
| GET | `/api/auth/me` | Sesi | Profil pengguna aktif |
| POST | `/api/auth/change-password` | Sesi + CSRF | Ganti password |
| GET | `/api/letters/types` | Publik | Template aktif (field internal disembunyikan) |
| POST | `/api/letters/preview` | Staf atau layanan umum aktif + CSRF | Render draf tanpa menyimpan atau mengalokasikan nomor |
| POST | `/api/letters/generate` | Staf atau layanan umum aktif + CSRF | Kirim DOCX/PDF dan tanda terima |
| POST | `/api/letters/:id/confirm-download` | Pembuat surat + CSRF | Konfirmasi unduhan dan arsipkan berkas |
| GET | `/api/public/search` | Staf | Cari guru/siswa setelah login |
| GET | `/api/letters/history` | ADMIN, OPERATOR | Riwayat + filter + paginasi |
| GET | `/api/letters/history/export` | ADMIN, OPERATOR | Ekspor CSV |
| GET | `/api/letters/history/:id` | ADMIN, OPERATOR | Detail surat |
| POST | `/api/letters/history/:id/cancel` | ADMIN | Batalkan surat |
| GET | `/api/letters/:id/download` | ADMIN, OPERATOR | Unduh ulang DOCX/PDF (SHA-256 diverifikasi) |
| GET | `/api/archives` | ADMIN | Daftar arsip |
| GET | `/api/archives/:letterId/:format` | ADMIN | Unduh arsip |
| GET/POST/PATCH/DELETE | `/api/employees`, `/api/students`, `/api/archive-codes` | Baca: staf; Tulis: ADMIN | Master data |
| GET | `/api/letter-templates`, `/api/letter-templates/:id`, `/api/letter-template-versions/:versionId/download` | ADMIN, OPERATOR | Template & unduhan versi |
| POST/PATCH/DELETE | `/api/letter-templates` | ADMIN | Unggah/ubah/nonaktifkan template |
| GET/POST/PATCH/DELETE | `/api/users` | ADMIN | Manajemen pengguna |
| GET | `/api/audit-logs` | ADMIN | Log audit |
| GET | `/api/dashboard/overview` | ADMIN, OPERATOR | Dashboard |
| GET | `/api/neon/status` | ADMIN | Ketersediaan integrasi |
| POST | `/api/neon/auth/verify` | Bearer Neon | Verifikasi JWT Neon tanpa sesi lokal |
| POST | `/api/neon/ai/chat`, `/api/neon/realtime/letters` | ADMIN, OPERATOR | Layanan Neon opsional |

Parameter `format` untuk unduhan menerima `docx` atau `pdf`. Filter daftar arsip di `GET /api/archives` memakai huruf kapital `DOCX` atau `PDF`. Parameter `kind` untuk unduhan template menerima `source` atau `compiled`. Nilai lain menghasilkan HTTP 400. Untuk pratinjau dan penerbitan, kirim `fields` berupa pasangan nama dan teks sesuai definisi template. Abaikan properti opsional yang tidak diisi. Jangan kirim `null`.
