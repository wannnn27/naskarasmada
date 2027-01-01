# Arsitektur SIPENA

React dan Vite menyajikan wizard serta rute admin yang dimuat sesuai kebutuhan. TanStack Query menyimpan sesi dan data halaman. Respons 401 menghapus sesi dan cache data. RequireAuth membawa pengguna kembali ke login. Browser memanggil NestJS melalui /api.

## Akses

Guard global membatasi laju, memverifikasi JWT dan tokenVersion terhadap akun aktif, memeriksa peran, lalu memeriksa CSRF. Akun dengan password sementara hanya dapat memakai operasi autentikasi. Logout dan penggantian password mencabut seluruh sesi akun. JWT tidak diperpanjang otomatis. Pencarian personel selalu membutuhkan sesi staf. Layanan mandiri untuk semua kategori memerlukan PUBLIC_LETTERS_ENABLED=1. Pengunjung mengisi manualPeople sesuai template. Data yang diberikan tidak ditautkan ke master sekolah.

## Penerbitan

LetterContextService mengambil data personel sesuai urutan pilihan pengguna. LibreOffice mengonversi DOCX ke PDF untuk pratinjau. PDF.js menampilkan halaman PDF sesuai ukuran dan posisi asli. Blok isi Word tetap tersedia untuk pembaca layar dan tampilan teks jika konversi atau penampil PDF gagal. Proses API menyimpan pasangan DOCX dan PDF di memori hingga 15 menit dengan batas total 32 MiB. Unduhan memakai berkas yang sama jika versi template, data, dan nomor cocok. Jika cache terhapus, server merender ulang dari data tervalidasi. Nomor otomatis yang dilihat staf masih sementara. Pengguna publik melihat penanda nomor otomatis. Draf tidak menulis riwayat, counter, atau arsip.

Saat pengguna mengunduh, LettersService mengunci requestId dalam transaksi PostgreSQL dan mengalokasikan nomor dengan NumberCounter per kode dan tahun. Kunci tambahan pada nomor yang dinormalisasi mencegah benturan manual dan otomatis. Web mengirim previewHash untuk memeriksa data, versi template, dan nomor yang ditampilkan. Jika berubah, transaksi dibatalkan dan pengguna harus memperbarui pratinjau. Jika PDF gagal, pengguna dapat mengambil Word dengan requestId dan isian yang sama tanpa mengalokasikan nomor baru.

Status GENERATED menandakan format yang diminta siap dikirim. PendingDownload menampung berkas sampai browser mengonfirmasi penerimaan setelah membaca seluruh respons dan memulai penyimpanan. Browser tidak melaporkan pembatalan dialog simpan atau hasil penulisan ke disk. Konfirmasi menggunakan X-Download-Receipt dan identitas pembuat. Server mengunci surat, menyimpan byte yang sama ke penyimpanan privat, menulis ArchiveFile, dan menghapus salinan sementara. Konfirmasi ulang tidak menggandakan arsip. PDF sementara untuk pratinjau riwayat tidak menambah berkas arsip.

PendingDownload yang berusia lebih dari 24 jam dibersihkan saat server mulai dan saat pembuatan unduhan berikutnya. Metadata surat tetap di riwayat untuk audit penomoran. Status RENDERING lebih dari sepuluh menit berubah menjadi FAILED saat startup atau saat riwayat dibaca. Setelah gangguan, cocokkan berkas fisik dengan database karena filesystem dan PostgreSQL tidak berbagi transaksi.

## Revisi oleh admin

Terapkan migrasi `20270101000000_letter_revisions` sebelum menjalankan rilis ini. Admin dapat menyertakan `revisionOfId` saat pratinjau dan unduhan untuk membuat revisi dari arsip aktif dengan jenis surat yang sama. Nomor yang sama hanya boleh dipertahankan melalui tautan revisi ini. Setiap koreksi memiliki requestId sendiri. Konfirmasi pertama mengunci surat asal dan memeriksa apakah sudah ada revisi aktif yang diarsipkan. Draf dan unduhan yang belum terkonfirmasi tidak menggantikan versi aktif. Riwayat mencatat setiap permintaan pembuatan surat, termasuk revisi.

## Pelaporan

Waktu pembuatan difilter dari tengah malam Asia/Jakarta hingga sebelum tengah malam hari berikutnya. Tanggal surat adalah kolom DATE. CSV UTF-8 dengan BOM memakai cursor 500 baris dan urutan createdAt serta id. Ekspor berjalan tanpa snapshot lintas batch. Perubahan status selama ekspor dapat memengaruhi hasil. Browser masih menampung hasil unduhan sebagai Blob.
