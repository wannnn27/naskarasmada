import { useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { categoryLabel, statusLabel } from '@/lib/format';
import { catalog, codes, people, history } from './demo-data';
import { Input } from '@/components/ui/input';

export default function DemoList() {
  const { pathname } = useLocation();
  const { id } = useParams();
  const [params] = useSearchParams();
  const status = params.get('status');
  const [q, setQ] = useState('');
  const archive = pathname === '/admin/arsip';
  let title = archive ? 'Arsip Surat' : id ? 'Detail Surat' : 'Riwayat Surat';
  let headers = ['Nomor', 'Jenis surat', 'Pemohon', 'Tanggal', 'Status'];
  let rows = history
    .filter(
      (h) =>
        (!archive || h.status === 'GENERATED') &&
        (!id || h.id === id) &&
        (!status || h.status === status),
    )
    .map((h) => [
      h.letterNumber,
      h.letterTypeLabel,
      h.applicantName,
      h.createdAtDisplay,
      statusLabel(h.status),
    ]);
  if (pathname === '/admin/template') {
    title = 'Template Surat';
    headers = ['Nama', 'Kategori', 'Isian'];
    rows = catalog.map((t) => [
      t.label,
      categoryLabel(t.category),
      t.fields.map((f) => f.label).join(', '),
    ]);
  } else if (pathname === '/admin/master') {
    title = 'Data Master';
    headers = ['Identitas', 'Nama', 'Keterangan'];
    rows = [
      ...people.map((p) => [p.identifier, p.name, p.detail]),
      ...codes.map((c) => [String(c), 'Klasifikasi surat', 'Kode arsip']),
    ];
  } else if (pathname === '/admin/pengguna') {
    title = 'Pengguna';
    headers = ['Nama pengguna', 'Peran', 'Status'];
    rows = [
      ['admin.demo', 'Administrator', 'Aktif'],
      ['operator.demo', 'Operator', 'Aktif'],
    ];
  } else if (pathname === '/admin/audit') {
    title = 'Log Audit';
    headers = ['Tanggal', 'Akun', 'Aktivitas'];
    rows = history
      .slice(0, 12)
      .map((h) => [
        h.createdAtDisplay,
        'operator.demo',
        h.letterTypeLabel + ' · ' + statusLabel(h.status),
      ]);
  }
  const matches = rows.filter((r) => r.join(' ').toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-1 text-sm text-ink-secondary">Data simulasi untuk portofolio · Hanya baca</p>
      {(id || status) && (
        <Link className="mt-3 inline-block font-semibold text-brand" to="/admin/riwayat">
          Lihat semua riwayat
        </Link>
      )}
      <div className="mt-5 rounded-xl border border-line bg-white shadow-card">
        <div className="flex items-center gap-4 p-4">
          <Input
            className="max-w-md"
            aria-label="Cari data"
            placeholder="Cari data…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <span className="whitespace-nowrap text-sm">{matches.length} hasil</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-brand-soft text-brand-dark">
              <tr>
                {headers.map((h) => (
                  <th className="p-4" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matches.map((row, i) => (
                <tr key={i} className="border-t border-line hover:bg-subtle">
                  {row.map((v, j) => (
                    <td className="min-w-32 p-4" key={j}>
                      {v}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!matches.length && <p className="p-6 text-center">Tidak ada data yang cocok.</p>}
      </div>
    </section>
  );
}
