# Checklist Rilis dan Serah Terima E-Surat

Checklist ini memisahkan pekerjaan yang sudah diterapkan di kode dari tindakan
yang membutuhkan pemilik repository, administrator server, Tata Usaha, dan
pimpinan sekolah. Jangan menandai kotak tanpa bukti.

## A. Kandidat SIPENA

- [ ] Catat commit, versi Node, PostgreSQL, browser, sistem operasi dan pemilik rilis.
- [ ] Jalankan [prosedur uji](TESTING.md) dan arsipkan hasil CI tanpa kredensial atau data pribadi.
- [ ] Pastikan rollback aplikasi dan pemulihan penyimpanan sudah dilatih.

## B. Insiden PII Git/hosting — owner repository

- [ ] Repository dibatasi/private dan deployment lama dihentikan.
- [ ] Branch, tag, PR, artifact, release, Pages, cache, fork, mirror, dan clone
  diinventarisasi.
- [ ] Pimpinan/petugas perlindungan data menerima laporan lingkup dan menentukan
  tindak lanjut.
- [ ] History seluruh ref disanitasi pada maintenance window yang disetujui.
- [ ] Hasil sanitasi direview sebelum force-push.
- [ ] Kolaborator menghapus clone lama dan re-clone repository bersih.
- [ ] Secret/credential yang mungkin terpapar telah dicabut dan diganti.
- [ ] Raw URL, commit lama, cache/platform, dan deployment diverifikasi tidak lagi
  dapat diakses sejauh berada dalam kendali sekolah.
- [ ] Seluruh DOCX aktif/legacy/master diperiksa untuk data contoh, identitas,
  komentar, tracked changes, dan metadata personal sebelum repository bersih
  dipublikasikan kepada pihak lain.
- [ ] Residual risk dan penutupan insiden ditandatangani.

## C. Server privat

- [ ] Gunakan [deployment NestJS dan React](DEPLOYMENT.md), koneksi migrasi langsung, STORAGE_ROOT persisten dengan izin minimum dan cadangan terenkripsi.
- [ ] Tinjau HOST, TLS, COOKIE_SECURE, TRUST_PROXY, origin, CSP frontend serta rahasia. Matikan Swagger dan surat publik kecuali disetujui.
- [ ] Verifikasi liveness, readiness 200/503, akses storage, alarm kegagalan, korelasi permintaan dan retensi audit.
- [ ] Uji LibreOffice sebagai akun layanan dan cocokkan PDF dengan DOCX.

## D. Validasi sebelum pilot

- [ ] Uji pergantian password, logout semua perangkat dan batas peran admin serta operator.
- [ ] Uji pencarian staf, penolakan pencarian publik, CSRF dan batas laju di belakang proxy.
- [ ] Pastikan penerbitan paralel, pembatalan, filter WIB, CSV serta pemulihan gagal konsisten dengan register.
- [ ] Periksa fokus keyboard, pembaca layar, zoom, layar sempit, dialog dan navigasi.

## E. UAT Tata Usaha dan dokumen

- [ ] Data owner menyetujui guru/staf, siswa, kode arsip, dan Kepala Sekolah.
- [ ] TU menyetujui 13 jenis bawaan aktif; 18 template legacy dinyatakan di luar
  scope pilot.
- [ ] Setiap 13 jenis dibuat dengan skenario normal, teks panjang, dan karakter
  khusus yang sah.
- [ ] Dua pemeriksa membuka DOCX di Microsoft Word tanpa repair warning.
- [ ] Kop, logo, font, margin, tabel, pagination, identitas, nomor, tanggal,
  klasifikasi, isi, dan tanda tangan benar.
- [ ] Print Preview dan sampel printer nyata lulus.
- [ ] Desktop dan perangkat/browser operasional yang benar-benar dipakai lulus.
- [ ] Hasil surat dipindah ke arsip resmi; Downloads dan QA dibersihkan sesuai
  retensi.
- [ ] Berita acara UAT ditandatangani TU dan pemilik layanan.

## F. Backup, restore, dan penomoran

- [ ] RPO/RTO dan retensi disahkan.
- [ ] Backup harian terenkripsi dijadwalkan ke media terpisah.
- [ ] Manifest dan SHA-256 diverifikasi.
- [ ] Restore master + database aktif (PostgreSQL) dilakukan di lingkungan
  terisolasi.
- [ ] Nomor setelah restore direkonsiliasi dengan register/surat yang telah
  terbit; tidak ada nomor terpakai ulang.
- [ ] SOP nomor manual, generate gagal, pembatalan, koreksi/pengganti, dan
  downtime disahkan.
- [ ] Rollback rilis tanpa rollback DB diuji sebagai jalur utama.

## G. Pelatihan dan pilot

- [ ] Pengguna TU, admin, pemilik teknis, dan pengganti telah ditetapkan.
- [ ] Hak akses setiap akun disetujui dan password awal diganti privat.
- [ ] TU dilatih memilih identitas, memeriksa ringkasan/Word, mengecek riwayat,
  mengekspor, membatalkan, logout, dan melaporkan insiden.
- [ ] Pilot dibatasi pengguna, perangkat, periode, dan volume.
- [ ] Pemeriksaan dua orang serta review harian aktif selama pilot.
- [ ] Kriteria stop/rollback dan jalur eskalasi tersedia di meja operator.
- [ ] Setelah pilot, temuan ditinjau sebelum keputusan produksi penuh.

## Kriteria stop segera

Hentikan generate baru bila identitas/penandatangan/nomor salah, nomor ganda,
DOCX rusak, token template tertinggal, database/health bermasalah, HTTPS/auth
gagal, backup melewati RPO, atau ada dugaan akses tidak sah/PII bocor. Pertahankan
database dan bukti, buat backup pra-tindakan, lalu ikuti SOP insiden/rollback.
