# Instalasi awal SIPENA di VPS khusus

Gunakan Ubuntu 24.04 LTS x86-64, Docker Engine dengan Compose v2 dan BuildKit, openssl dan curl. Arahkan DNS A subdomain sekolah ke IPv4 VPS. Hapus AAAA yang tidak sesuai. Izinkan TCP 80 dan 443, batasi SSH ke pengelola dengan kunci publik. Gunakan DNS tanpa proxy tambahan karena API mempercayai satu proxy.

Ekstrak paket di direktori privat, lalu jalankan dari akar proyek dengan akun pengelola Docker.

```bash
bash ops/vps/install.sh surat.sekolah.sch.id
```

Ganti domain contoh. Siapkan dua sandi unik minimal 12 karakter dengan huruf dan angka untuk admin dan operator. Simpan di pengelola sandi. Instalasi memakai PostgreSQL baru di VPS, tanpa Neon atau impor data sekolah. Kode arsip juga kosong. Formulir publik dinonaktifkan. Jangan jalankan instalasi awal pada server berisi data lama.

Sebelum penggunaan resmi, periksa identitas sekolah dan template, ubah sandi awal masing-masing akun, uji hak akses, pembuatan DOCX dan PDF memakai data contoh. Pastikan /health/ready mengembalikan JSON status ok. Siapkan backup terenkripsi di luar VPS untuk database, volume documents dan ops/vps/.env, lalu uji pemulihan terisolasi. Jangan membagikan .env atau menjalankan docker compose down -v.

Untuk diagnosis dari ops/vps gunakan docker compose ps dan docker compose logs --tail 80 api web. Sensor informasi pribadi sebelum berbagi log.
