# Arsitektur SIPENA

React dan Vite menyajikan wizard serta rute admin yang dimuat sesuai kebutuhan. TanStack Query menyimpan sesi dan data halaman. Respons 401 menghapus sesi dan cache data. RequireAuth membawa pengguna kembali ke login. Browser memanggil NestJS melalui /api.

## Akses

Guard global membatasi laju, memverifikasi JWT dan tokenVersion terhadap akun aktif, memeriksa peran, lalu memeriksa CSRF. Akun dengan password sementara hanya dapat memakai operasi autentikasi. Logout dan penggantian password mencabut seluruh sesi akun. JWT tidak diperpanjang otomatis. Pencarian personel selalu membutuhkan sesi staf. Pembuatan surat umum tanpa personel perlu diaktifkan secara eksplisit.

## Penerbitan

LetterContextService mengambil data personel sekaligus dan menyusun ulang sesuai pilihan pengguna. LettersService mengunci requestId dalam transaksi PostgreSQL, memeriksa hash dan versi template, lalu mengalokasikan nomor dengan NumberCounter per kode dan tahun. Kunci transaksi tambahan pada nomor yang dinormalisasi melindungi benturan manual dan otomatis. Kode arsip bersifat tetap. Tidak ada migrasi skema baru.

Setelah commit, berkas DOCX disimpan di STORAGE_ROOT dan dicatat dalam ArchiveFile. Status GENERATED menandakan DOCX tersimpan. PDF merupakan hasil turunan. Status RENDERING lebih dari sepuluh menit berubah menjadi FAILED saat startup atau saat riwayat dibaca. Pengulangan requestId dan payload yang identik dapat mengambil kembali pekerjaan gagal tanpa mengalokasikan nomor baru. Rekonsiliasi berkas fisik dengan database setelah gangguan karena filesystem dan PostgreSQL tidak berbagi transaksi.

## Pelaporan

Waktu pembuatan difilter dari tengah malam Asia/Jakarta hingga sebelum tengah malam hari berikutnya. Tanggal surat adalah kolom DATE. CSV UTF-8 dengan BOM memakai cursor 500 baris dan urutan createdAt serta id. Ekspor berjalan tanpa snapshot lintas batch. Perubahan status selama ekspor dapat memengaruhi hasil. Browser masih menampung hasil unduhan sebagai Blob.
