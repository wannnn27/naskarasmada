import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '@/providers/session';
import { StatCard } from '@/components/page-header';
import { Archive, Download, Plus, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { downloadAndSave, errorMessage, request } from '@/lib/api';

type FileRow = {
  letter: string;
  label: string;
  number: string;
  format: 'pdf' | 'docx';
  confirmed: number;
  revision: boolean;
  superseded: boolean;
  editable: boolean;
};

export default function DemoArchives() {
  const { isAdmin } = useSession();
  const { pathname } = useLocation();
  const { id } = useParams();
  const dashboard = pathname === '/admin';
  const [busy, setBusy] = useState('');
  const query = useQuery({
    queryKey: ['archives', 'cloud-demo'],
    queryFn: () => request<{ items: FileRow[] }>('/archives'),
    staleTime: 0,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
  });
  const files = query.data?.items.filter((f) => !id || f.letter === id) ?? [];
  const letters = files.filter((file, i) => files.findIndex((f) => f.letter === file.letter) === i);
  async function save(file: FileRow) {
    setBusy(file.letter + file.format);
    try {
      await downloadAndSave('/archives/' + file.letter + '/' + file.format);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy('');
    }
  }
  return (
    <section
      className={
        pathname.startsWith('/admin') ? 'space-y-5' : 'mx-auto max-w-5xl space-y-5 px-4 py-8'
      }
    >
      {dashboard && query.data && (
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          <StatCard label="Surat" value={letters.filter((r) => !r.superseded).length} />
          <StatCard label="Revisi" value={letters.filter((r) => r.revision).length} tone="violet" />
          <StatCard label="Berkas" value={files.length} tone="success" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Archive className="text-brand" />
          {dashboard
            ? 'Aktivitas surat'
            : pathname.includes('riwayat')
              ? 'Riwayat surat'
              : isAdmin
                ? 'Arsip surat'
                : 'Arsip surat saya'}
        </h1>
        <Button asChild>
          <Link to="/">
            <Plus className="size-4" />
            Buat surat
          </Link>
        </Button>
      </div>
      <p className="text-sm text-ink-secondary">
        Hanya berkas yang sudah diunduh dari browser ini yang tampil. Arsip demo tersedia selama 24
        jam. Gunakan data fiktif.{' '}
        {!isAdmin && (
          <Link className="font-semibold text-brand underline" to="/login">
            Coba perbaiki sebagai Admin TU
          </Link>
        )}
      </p>
      {query.isPending ? (
        <p role="status">Memuat arsip…</p>
      ) : query.isError ? (
        <Button onClick={() => void query.refetch()}>Coba lagi</Button>
      ) : (
        <div className="divide-y divide-line rounded-xl border border-line bg-white shadow-card">
          {!letters.length && (
            <p className="px-4 py-12 text-center text-ink-secondary">
              Belum ada surat yang diunduh.
            </p>
          )}
          {(dashboard ? letters.slice(0, 5) : letters).map((file) => (
            <article
              key={file.letter}
              className="flex flex-wrap items-center justify-between gap-3 p-5"
            >
              <div className="min-w-0">
                <h2 className="font-bold text-ink [overflow-wrap:anywhere]">{file.label}</h2>
                {file.superseded ? (
                  <span className="text-sm text-ink-secondary">Versi lama</span>
                ) : (
                  file.revision && (
                    <span className="text-sm font-semibold text-emerald">Hasil revisi</span>
                  )
                )}
                <p className="text-sm text-brand [overflow-wrap:anywhere]">{file.number}</p>
                <time className="text-xs text-ink-secondary">
                  {new Date(file.confirmed * 1000).toLocaleString('id-ID', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </time>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && file.editable && !file.superseded && (
                  <Button size="sm" asChild>
                    <Link to={'/perbaiki/' + file.letter}>
                      <Pencil className="size-4" />
                      Perbaiki surat
                    </Link>
                  </Button>
                )}
                {files
                  .filter((f) => f.letter === file.letter)
                  .map((file) => (
                    <Button
                      key={file.format}
                      size="sm"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => void save(file)}
                    >
                      <Download className="size-4" />
                      {busy === file.letter + file.format
                        ? 'Mengunduh…'
                        : 'Unduh ' + (file.format === 'pdf' ? 'PDF' : 'Word')}
                    </Button>
                  ))}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
