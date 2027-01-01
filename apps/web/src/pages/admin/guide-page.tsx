import {
  Archive,
  BookOpen,
  CheckCircle2,
  FileSignature,
  Hash,
  Lock,
  ShieldCheck,
  UserRound,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

import { useSession } from '@/providers/session';

const STEP_ITEMS = [
  {
    icon: <FileSignature className="h-4 w-4" />,
    title: '1. Pilih jenis surat',
    body: 'Pilih kategori Guru & Staf, Siswa/Murid, atau Umum/Eksternal lalu pilih template yang sesuai. Hanya template aktif yang ditampilkan.',
  },
  {
    icon: <Users className="h-4 w-4" />,
    title: '2. Pilih personel resmi',
    body: 'Cari berdasarkan nama, NIP, atau NIS/NISN dari master sekolah. Template satu personel hanya menerima satu orang; template banyak personel mengikuti batas maksimum bila ada.',
  },
  {
    icon: <BookOpen className="h-4 w-4" />,
    title: '3. Isi detail surat',
    body: 'Lengkapi field wajib seperti tanggal surat, keperluan, dan rentang tanggal. Jika tanggal selesai lebih awal dari tanggal mulai, sistem menolak data.',
  },
  {
    icon: <CheckCircle2 className="h-4 w-4" />,
    title: '4. Periksa dan unduh surat',
    body: 'Pilih Buat Pratinjau Surat. Koreksi isian atau personel di panel Edit surat, lalu pilih Perbarui pratinjau. Admin dapat mengubah nomor manual. Unduh Word atau PDF setelah surat benar.',
  },
];

export function GuidePage() {
  const { isStaff, isAdmin } = useSession();
  if (!isStaff)
    return (
      <div>
        <PageHeader
          eyebrow="Layanan umum"
          title="Panduan Penggunaan"
          description="Pilih template, isi data, lalu periksa surat sebelum mengunduh."
          actions={
            <Button asChild>
              <Link to="/">Buka layanan surat</Link>
            </Button>
          }
        />
        <Card>
          <CardHeader>
            <CardTitle>Cara membuat surat</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="list-decimal space-y-4 pl-5 text-sm leading-relaxed text-ink-secondary marker:font-bold marker:text-brand">
              <li>
                Pilih kategori Guru & Staf, Siswa / Murid, atau Umum / Eksternal. Jika layanan
                ditutup atau jenis surat tidak tersedia, hubungi Tata Usaha.
              </li>
              <li>Isi kolom wajib sesuai keperluan. Hindari memasukkan data pribadi orang lain.</li>
              <li>
                Periksa tujuan, tanggal, dan isi surat di pratinjau. Setelah memperbaiki isian,
                pilih Perbarui pratinjau sebelum mengunduh.
              </li>
              <li>
                Unduh Word atau PDF jika tersedia. Catat nomor surat yang muncul. Jika unduhan gagal
                setelah nomor terbit, sampaikan nomor itu kepada Tata Usaha agar surat bisa
                ditelusuri.
              </li>
            </ol>
          </CardContent>
        </Card>
      </div>
    );
  return (
    <div>
      <PageHeader
        eyebrow="Panduan SIPENA"
        title="Panduan Penggunaan"
        description="Alur ringkas pembuatan surat, aturan penomoran, pengelolaan template, dan keamanan data untuk pengguna serta staf Tata Usaha."
        actions={
          <Button asChild>
            {isAdmin ? (
              <Link to="/admin/template">Kelola Template</Link>
            ) : (
              <Link to="/">Buat Surat Sekarang</Link>
            )}
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{isAdmin ? 'Pengelolaan Template' : 'Alur Pembuatan Surat'}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {isAdmin ? (
              <ol className="list-decimal space-y-3 pl-5 text-sm text-ink-secondary marker:text-brand">
                <li>
                  Untuk jenis surat baru, pilih Tambah Template pada dashboard dan unggah dokumen
                  DOCX.
                </li>
                <li>
                  Untuk perubahan format, pilih template yang sudah ada lalu pilih Unggah Versi
                  Baru.
                </li>
                <li>Periksa riwayat versi dan status aktif di halaman Template Surat.</li>
              </ol>
            ) : (
              STEP_ITEMS.map((item) => (
                <div key={item.title} className="flex gap-3">
                  <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                    {item.icon}
                  </span>
                  <div>
                    <p className="text-[13.5px] font-bold text-ink">{item.title}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-secondary">
                      {item.body}
                    </p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Aturan Penomoran Surat</CardTitle>
              <Hash className="h-4 w-4 text-ink-muted" />
            </CardHeader>
            <CardContent className="space-y-2.5 text-[13px] text-ink-secondary">
              <p>
                Format nomor:{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-ink">
                  {'{kode}/{urut:3}/{suffix}/{tahun}'}
                </code>
                . Tahun diambil dari tanggal surat, urutan dihitung per kode klasifikasi dan tahun.
              </p>
              <p>
                Nomor dialokasikan otomatis saat dokumen dibuat. Nomor milik surat yang dibatalkan
                tidak pernah dipakai ulang.
              </p>
              <p>
                Admin dapat mengisi nomor surat manual. Nomor manual wajib unik dan tidak boleh sama
                dengan nomor yang sudah terpakai.
              </p>
              <p className="rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-brand">
                Pengguna publik tidak melihat kode klasifikasi internal. Kode arsip ditentukan
                sistem dari template.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Keamanan &amp; Peran</CardTitle>
              <ShieldCheck className="h-4 w-4 text-ink-muted" />
            </CardHeader>
            <CardContent className="space-y-2.5 text-[13px] text-ink-secondary">
              <div className="flex items-start gap-2">
                <Badge variant="brand">ADMIN</Badge>
                <p className="flex-1">
                  Mengelola pengguna, template, data master, arsip, pembatalan surat, nomor manual,
                  dan melihat log audit.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <Badge variant="neutral">OPERATOR</Badge>
                <p className="flex-1">
                  Membuat surat, mengelola riwayat, mengunduh arsip, dan melihat data master dalam
                  mode baca.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <Badge variant="success">PUBLIK</Badge>
                <p className="flex-1">
                  Bila layanan publik aktif, pengunjung bisa mengisi sendiri identitas dan detail
                  surat tanpa akun. Pencarian siswa dan pegawai memerlukan akun staf. Riwayat,
                  arsip, dan data master hanya dapat diakses staf yang login.
                </p>
              </div>
              <p className="flex gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-[12px] text-ink-muted">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Password disimpan dengan Argon2id. Sesi memakai cookie httpOnly dan dilindungi CSRF.
                Password sementara wajib diganti pada login pertama.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Template &amp; Dokumen</CardTitle>
            <FileSignature className="h-4 w-4 text-ink-muted" />
          </CardHeader>
          <CardContent className="space-y-2.5 text-[13px] text-ink-secondary">
            <p>
              Template DOCX memakai placeholder Docxtemplater. Field wajib:{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11.5px]">
                nomor_surat
              </code>
              ,{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11.5px]">
                tanggal_surat
              </code>
              , serta{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11.5px]">nama</code>{' '}
              atau loop{' '}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11.5px]">people</code>.
            </p>
            <p>
              Setiap unggahan template menjadi versi baru. Surat yang sudah dibuat menyimpan versi
              template yang dipakai sehingga unggahan baru tidak mengubah dokumen historis.
            </p>
            <p>
              PDF dibuat melalui LibreOffice headless di server. Jika tidak tersedia, unduhan PDF
              menampilkan pesan yang jelas dan pengguna dapat memakai file Word.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Arsip &amp; Audit</CardTitle>
            <Archive className="h-4 w-4 text-ink-muted" />
          </CardHeader>
          <CardContent className="space-y-2.5 text-[13px] text-ink-secondary">
            <p>
              Untuk mengoreksi surat, buka Arsip, pilih Perbaiki, lalu unduh hasil revisi. Surat
              asli tetap tersimpan. Hanya format final yang sudah diunduh masuk arsip. Draf dan
              percobaan unduhan yang gagal tidak masuk arsip. Jika konfirmasi gagal, pilih Coba
              arsipkan lagi. Unduhan hanya dapat dilakukan staf yang berwenang dan setiap berkas
              diverifikasi checksum SHA-256-nya.
            </p>
            <p>
              Aktivitas penting seperti login, perubahan data, pembuatan surat, pembatalan, dan
              unduhan arsip dicatat pada log audit tanpa menyimpan password, token, atau nomor
              identitas lengkap.
            </p>
            <div className="flex items-start gap-2">
              <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              <p>
                Staf dapat membuka kembali dokumen kapan saja melalui menu{' '}
                <strong>Riwayat Surat</strong> atau <strong>Arsip Surat</strong>.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
