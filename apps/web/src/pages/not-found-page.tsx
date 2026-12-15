import { ArrowLeft, FileQuestion } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-line bg-card p-8 text-center shadow-float">
        <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
          <FileQuestion className="h-7 w-7" />
        </span>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.16em] text-brand">404</p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-ink">Halaman tidak ditemukan</h1>
        <p className="mt-1 text-[13px] text-ink-muted">
          Tautan yang Anda buka tidak tersedia atau sudah dipindahkan.
        </p>
        <Button className="mt-5" asChild>
          <Link to="/">
            <ArrowLeft className="h-4 w-4" /> Kembali ke Portal SIPENA
          </Link>
        </Button>
      </div>
    </main>
  );
}
