# Panduan Operasional E-Surat SMADA

Panduan ini ditujukan kepada pengguna Tata Usaha dan administrator teknis SMAN 2 Wonosari.

## Batas penggunaan

E-Surat saat ini menyediakan 13 jenis surat otomatis:

1. Permohonan izin guru/staf.
2. Permohonan cuti guru/staf.
3. Pemberitahuan sakit guru/staf.
4. Surat tugas guru/staf.
5. Surat keterangan guru/staf.
6. Izin tidak masuk siswa.
7. Dispensasi kegiatan untuk satu sampai tiga siswa dalam satu surat.
8. Surat pengantar umum/eksternal.
9. Surat pengantar cuti guru/staf.
10. Permohonan penceramah.
11. Surat keterangan kehilangan milik siswa.
12. Surat rekomendasi siswa.
13. Undangan umum/eksternal.

Administrator memantau ringkasan operasional dari dashboard `/admin` dan dapat
menambahkan template DOCX lain dari menu **Template Surat** (`/admin/template`).

Template bawaan berada di apps/api/assets/templates. Kelola versi melalui Template Surat.

Pratinjau menampilkan halaman PDF. Gunakan tombol + dan − untuk memperbesar atau memperkecil, lalu klik persentase untuk menyesuaikan lebar. Gunakan panah untuk berpindah halaman. Pilih **Unduh PDF** untuk mempertahankan tata letak. Word dapat menata ulang halaman sesuai font dan aplikasi. Jika muncul **Pratinjau teks saja**, pilih **Coba lagi** untuk memeriksa tata letak sebelum mengunduh. Persetujuan resmi tetap mengikuti prosedur sekolah.

## Peran dan tanggung jawab

| Peran | Tanggung jawab minimum |
| --- | --- |
| Pengunjung | Pilih template aktif dan isi sendiri identitas saat layanan mandiri dibuka. Pencarian data master memerlukan akun staf. |
| Operator TU (`operator`, dengan login) | Membuat dan memeriksa surat, mencari data master, melihat detail riwayat, dan mengekspor rekap; tidak dapat memakai nomor manual, membatalkan, atau mengelola template |
| Administrator (`admin`, dengan login) | Menjaga service, akun, TLS, data master, template, backup/restore; dapat melihat riwayat, mengekspor, memakai nomor manual, membatalkan, dan menambah template |
| Pemilik data/pimpinan | Menetapkan hak akses, retensi, kebijakan nomor surat, penerimaan pilot, dan respons insiden data pribadi |

Masuk dengan akun masing-masing dan ganti password sementara. Keluar dari akun akan mengakhiri seluruh sesi akun tersebut.

## Layanan mandiri dan layanan TU

Saat layanan mandiri aktif, pengunjung dapat memilih template guru, siswa atau umum.
Isi identitas sesuai dokumen pribadi. Sistem tidak mencari atau memperbarui data
master dari isian publik. Periksa informasi tersebut sebelum pengesahan surat.
Petugas masuk melalui **Masuk TU** lalu memilih **Buat surat** untuk membantu
pemohon menggunakan data master.

Di **Template Surat**, unggah DOCX yang sudah dibersihkan dari data pribadi
dan contoh identitas. Template yang lolos validasi langsung aktif. Katalog
terbuka akan diperbarui dalam 30 detik atau saat jendela kembali aktif.
Menonaktifkan template menyembunyikannya dari katalog tanpa menghapus arsip.

## Aturan keamanan data

- Gunakan aplikasi hanya dari perangkat sekolah yang disetujui dan terkunci.
- Jangan mengirim Excel master, JSON, SQLite, backup, atau DOCX melalui kanal pribadi yang tidak disetujui.
- Jangan menyimpan hasil surat permanen di folder `Downloads`; pindahkan ke sistem/folder arsip sekolah dengan hak akses terbatas.
- Jangan menaruh data produksi atau backup di Git, GitHub, cloud drive publik, atau folder sinkronisasi tanpa persetujuan dan enkripsi.
- Jangan membagikan kata sandi, hash kata sandi, atau `JWT_SECRET` di chat, tiket publik, screenshot, maupun commit.
- Kunci layar atau logout ketika meja ditinggalkan.
- Riwayat aplikasi menampilkan identitas dan nomor surat; aksesnya juga harus dibatasi.

Kandidat lokal telah mengeluarkan data operasional dari Git index, tetapi history/remote lama pernah memuat data pribadi. Administrator wajib menyelesaikan tindakan P0 pada [Audit Produksi](AUDIT_PRODUKSI.md#p0-respons-data-pribadi) sebelum rollout.

## Checklist mulai hari kerja

Administrator atau petugas yang ditunjuk:

- Pastikan aplikasi berjalan dari rilis yang disetujui, bukan dari working tree pengembangan.
- Pastikan backup terakhir berhasil dan tersedia pada media terpisah yang terenkripsi.
- Pastikan reverse proxy HTTPS dan sertifikat aktif bila layanan dipakai melalui LAN.
- Periksa health lokal:

  ```powershell
  Invoke-RestMethod http://127.0.0.1:3000/health/ready
  ```

- Pastikan respons berstatus ok. Verifikasi template secara terpisah dari menu Template Surat.
- Cocokkan jumlah/sampel master melalui pencarian dan laporan import yang disetujui; health sengaja tidak membuka jumlah data.
- Jika status tidak sehat atau master berubah tanpa jadwal, hentikan penerbitan surat dan hubungi administrator.

Pengguna:

- Buka alamat HTTPS resmi dari bookmark sekolah. Jangan mengabaikan peringatan sertifikat browser.
- Login menggunakan akun operator atau admin yang diberikan sekolah. Dashboard menyediakan tombol Buat surat dan menu Panduan TU.
- Pastikan nama aplikasi, tanggal, dan koneksi sesuai; jangan lanjut melalui salinan situs atau alamat IP yang tidak diumumkan admin.

## Alur membuat surat

### 1. Pilih kategori dan jenis surat

Pilih kategori guru/staf, siswa, atau umum/eksternal, lalu pilih jenis surat yang sesuai. Pastikan tujuan surat sesuai dengan label dan penandatangan yang berlaku:

- Surat tugas/perintah dapat memuat guru/staf tanpa batas jumlah; dispensasi tetap dibatasi satu sampai tiga siswa.
- Surat tugas, surat keterangan, pengantar, rekomendasi, permohonan, dan undangan ditandatangani Kepala Sekolah.
- Permohonan izin, cuti, dan sakit guru/staf ditandatangani pemohon.
- Izin siswa ditandatangani orang tua/wali.

### 2. Pilih personel dari data master

Cari menggunakan nama, NIP, NIS, atau NISN. **Klik hasil pencarian yang benar**; mengetik teks saja belum berarti data telah dipilih.

Khusus surat dispensasi, pilih satu siswa lalu cari kembali untuk menambahkan
siswa kedua atau ketiga. Hapus pilihan yang keliru sebelum melanjutkan. Sistem
menolak siswa duplikat dan lebih dari tiga siswa.

Sebelum lanjut, cocokkan sekurang-kurangnya:

- nama lengkap;
- NIP untuk guru/staf, atau NIS/NISN dan kelas untuk siswa;
- unit/status lain yang relevan.

Jika ada dua nama mirip, gunakan nomor identitas sebagai pembeda. Bila orang tidak ditemukan atau datanya salah, jangan membuat identitas pengganti dan jangan edit JSON; minta administrator memperbarui Excel master, menjalankan import, lalu me-restart aplikasi.

### 3. Isi data surat

- Periksa tanggal surat serta rentang tanggal izin/tugas.
- Pilih kode klasifikasi arsip yang benar dari direktori resmi.
- Isi keperluan secara spesifik, singkat, dan tanpa data pribadi yang tidak diperlukan.
- Isi field khusus, misalnya jenis cuti, nama wali, kegiatan, penyelenggara, dan tempat.
- Secara normal, **kosongkan nomor surat manual** agar server mengalokasikan nomor unik ketika dokumen dibuat.
- Hanya role admin dapat memakai nomor manual setelah mendapat nomor dari pejabat pengelola. Operator tidak dapat melewati pembatasan ini.

### 4. Periksa dan koreksi draf

Pilih **Buat Pratinjau Surat**. Periksa hal berikut.

- jenis surat dan identitas subjek;
- tanggal;
- kode klasifikasi;
- keperluan dan seluruh field khusus;
- nama/peran penandatangan;
- nomor manual bila digunakan.

Gunakan **Edit surat** untuk memperbaiki detail atau personel, lalu pilih **Perbarui pratinjau**. Admin dapat mengoreksi nomor di kolom **Nomor Surat Manual**. Nomor otomatis yang tampil masih sementara. Jika nomor sudah dipakai petugas lain, perbarui pratinjau dan periksa nomor baru.

### 5. Unduh surat final

- Klik unduh satu kali dan tunggu status selesai.
- Catat nomor surat yang dikembalikan aplikasi.
- Jika koneksi terputus setelah klik, periksa menu Riwayat sebelum mencoba lagi. Jangan mengulang berkali-kali atau membuat form baru karena dapat menghasilkan reservasi nomor berbeda.
- Setelah unduhan dikonfirmasi, aplikasi menyimpan format yang diunduh di **Arsip Surat** dan mengunci isi surat. Draf tidak masuk arsip. Jika konfirmasi gagal, pilih **Coba arsipkan lagi** sebelum menutup halaman. Simpan juga file sesuai prosedur kearsipan sekolah.

### 6. Pemeriksaan DOCX wajib

Buka hasil di Microsoft Word atau aplikasi DOCX yang ditetapkan sekolah. Periksa:

- file terbuka tanpa pesan repair/corrupt;
- kop, logo, margin, spasi, tabel, pagination, dan area tanda tangan;
- nama dan nomor identitas subjek;
- nomor dan kode surat;
- semua tanggal, isi keperluan, dan ejaan;
- nama, jabatan, dan NIP penandatangan;
- tidak ada token seperti `{{ ... }}`, `{% ... %}`, teks contoh, atau field kosong yang seharusnya terisi;
- hasil Print Preview dan, untuk pilot, satu sampel cetak.

Gunakan pemeriksaan dua orang untuk masa pilot atau surat berisiko tinggi. Jika salah, jangan edit nomor/identitas secara diam-diam di DOCX. Koreksi sumber/form, generate sesuai kebijakan nomor, lalu dokumentasikan pembatalan atau penggantian nomor.

### 7. Terbitkan dan arsipkan

Setelah disetujui, simpan DOCX/PDF final sesuai tata nama, klasifikasi, retensi, dan lokasi arsip sekolah. Riwayat aplikasi bukan pengganti sistem kearsipan resmi.

### 8. Riwayat, ekspor, dan pembatalan

- Login sebagai operator atau admin, lalu pilih **Riwayat Surat** di ruang kerja TU.
- Gunakan pencarian serta filter status, jenis, tanggal pembuatan, dan username operator; navigasikan halaman bila hasil banyak. Rentang tanggal mengikuti WIB dan mencakup seluruh tanggal akhir. Klik nomor surat untuk memeriksa detail dan jejak pembatalan.
- **Ekspor hasil** mengekspor CSV sesuai filter aktif. Simpan CSV sebagai PII di lokasi terbatas dan hapus dari Downloads setelah dipindahkan.
- Pembatalan hanya untuk admin. Buka tindakan **Batalkan**, isi alasan minimal lima karakter, lalu centang konfirmasi bahwa nomor tidak dapat dipakai kembali.
- Pembatalan tidak menghapus record dan tidak membuat nomor dapat digunakan ulang.
### 9. Perbaikan dari arsip

1. Masuk sebagai admin dan buka **Arsip Surat → Perbaiki** atau **Riwayat Surat → Detail → Perbaiki surat**.
2. Periksa isian lama. Jika format berubah, formulir memakai template aktif terbaru. Periksa ulang bagian yang berubah dan lengkapi isian baru.
3. Pertahankan nomor yang ditampilkan untuk koreksi pada surat yang sama. Jika prosedur sekolah mengharuskan nomor baru, ganti nomornya atau kosongkan agar nomor dialokasikan otomatis.
4. Buat pratinjau, periksa hasil, lalu unduh. Versi sebelumnya tetap tersedia. Detail surat menghubungkan kedua versi setelah unduhan dikonfirmasi.
5. Lakukan koreksi berikutnya dari versi terakhir. Surat yang dibatalkan tidak dapat diperbaiki. Ikuti prosedur sekolah untuk penggantian surat yang dibatalkan.

## Menangani kesalahan

| Gejala | Tindakan aman |
| --- | --- |
| Data personel tidak ditemukan/salah | Hentikan form; minta admin memperbarui Excel, validasi import, `--write`, lalu restart |
| Kode arsip ditolak | Pilih kode dari direktori; jangan mengarang kode |
| Kembali ke login admin | Login ulang; jika berulang, minta administrator lain memeriksa akun dan secret |
| HTTP 403 / CSRF atau akses admin | Browser mencoba mengambil token baru dan mengulang satu kali. Jika mengakses fungsi admin, login sebagai admin; selain itu minta admin memeriksa secret stabil dan durasi session |
| HTTP 409 / proses sedang berjalan / nomor konflik | Tunggu, cek Riwayat, lalu minta admin memeriksa status; jangan klik berulang |
| Aplikasi tanpa autentikasi menolak akses jaringan | Ini kontrol local-only; admin harus memasang autentikasi dan HTTPS, bukan mematikan kontrol |
| `/health/ready` gagal atau status tidak sehat | Hentikan penerbitan; simpan bukti waktu/error dan eskalasi |
| DOCX rusak, layout berubah, penandatangan salah, atau token tersisa | Jangan terbitkan; simpan sampel, hentikan jenis terkait, pulihkan template yang diketahui baik, restart, dan uji semua jenis |
| Nomor tampak meloncat | Cek Riwayat untuk generate gagal/percobaan; jangan mengubah database langsung |
| Ikon/font tidak tampil pada jaringan tertutup | Fungsi inti mungkin tetap jalan; laporkan ke admin. Asset eksternal perlu dipindahkan lokal sebelum penggunaan air-gapped |

Catat insiden dengan waktu, pengguna, jenis surat, nomor/request ID bila ada, screenshot tanpa menyebarkan data berlebih, dan keputusan penyelesaian.

## Pemeliharaan administrator

Pilih **Template Surat → Riwayat versi** untuk memeriksa berkas lama. Unduh sumber, periksa isinya di Word dan gunakan unggahan versi baru bila diperlukan. Ikuti batas ukuran pada formulir. Periksa hasil cetak sebelum pemakaian.

Kode arsip tersimpan tidak dapat diganti. Buat kode baru, sesuaikan template dan nonaktifkan kode lama. Gunakan **Riwayat Surat → Hari ini** untuk rekap WIB. Ekspor mengikuti filter di layar untuk semua halaman. Bila PDF gagal, unduh DOCX dari nomor yang sama. Periksa status gagal dan arsip bersama administrator sebelum membuat surat pengganti.

Ikuti [panduan deployment](DEPLOYMENT.md) untuk data master, pencadangan PostgreSQL dan penyimpanan privat. Uji pemulihan di lingkungan terpisah dan cocokkan nomor terakhir dengan register resmi.

## Checklist penutupan hari kerja

- Pastikan seluruh DOCX final telah dipindahkan dari Downloads ke arsip resmi.
- Cocokkan surat hari itu dengan menu Riwayat dan register resmi.
- Laporkan generate gagal, nomor tidak terpakai, atau koreksi surat.
- Logout dan tutup browser; kunci perangkat.
- Pastikan backup terjadwal berhasil dan tidak tersimpan pada media publik.

## Checklist penerimaan pilot

Sebelum pilot dimulai, pemilik layanan menandatangani bahwa:

- respons insiden PII/Git P0 telah selesai dan diverifikasi;
- rilis dijalankan dari lokasi privat dengan hak akses terbatas;
- LAN menggunakan autentikasi, secret stabil, HTTPS, firewall, dan sertifikat tepercaya;
- backup serta simulasi restore berhasil;
- data master dan Kepala Sekolah telah diverifikasi;
- automated test serta 13 jenis aktif lulus QA data, Word, dan cetak;
- kebijakan nomor manual, pembatalan, retensi, serta eskalasi sudah tertulis;
- pengguna TU telah dilatih dan masa pilot memakai pemeriksaan dua orang;
- 18 template belum aktif dinyatakan di luar cakupan;
- pemilik teknis dan pengganti, jam dukungan, serta prosedur rollback sudah ditetapkan.
