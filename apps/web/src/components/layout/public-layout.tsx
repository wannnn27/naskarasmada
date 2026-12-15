import { HelpCircle, LogOut, Menu, ShieldCheck, UserRound } from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSession } from '@/providers/session';
import { cn } from '@/lib/utils';

export function PublicLayout() {
  const { user, isStaff, logout } = useSession();
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5" aria-label="SIPENA, halaman utama">
            <BrandLogo />
            <span className="leading-tight">
              <strong className="block text-[15px] font-extrabold tracking-wide text-ink">SIPENA</strong>
              <small className="block text-[11.5px] text-ink-muted">SMAN 2 Wonosari</small>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors',
                  isActive ? 'bg-brand-soft text-brand' : 'text-ink-secondary hover:bg-muted hover:text-ink',
                )
              }
            >
              Buat Surat
            </NavLink>
            {isStaff ? (
              <>
                <NavLink
                  to="/admin/riwayat"
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors',
                      isActive ? 'bg-brand-soft text-brand' : 'text-ink-secondary hover:bg-muted hover:text-ink',
                    )
                  }
                >
                  Riwayat Surat
                </NavLink>
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors',
                      isActive ? 'bg-brand-soft text-brand' : 'text-ink-secondary hover:bg-muted hover:text-ink',
                    )
                  }
                >
                  Ruang Kerja TU
                </NavLink>
              </>
            ) : null}
          </nav>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setHelpOpen(true)}>
              <HelpCircle className="h-4 w-4" />
              <span className="hidden sm:inline">Bantuan</span>
            </Button>
            {user ? (
              <>
                <span className="hidden items-center gap-2 rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs sm:flex">
                  <UserRound className="h-3.5 w-3.5 text-brand" />
                  <span className="font-semibold text-ink">{user.username}</span>
                  <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                    {user.role}
                  </span>
                </span>
                <Button variant="secondary" size="sm" onClick={handleLogout}>
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Keluar</span>
                </Button>
              </>
            ) : (
              <Button variant="secondary" size="sm" asChild>
                <Link to="/login">
                  <ShieldCheck className="h-4 w-4" /> Masuk Staf
                </Link>
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMenuOpen((value) => !value)}
              aria-label="Buka navigasi"
              aria-expanded={menuOpen}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {menuOpen ? (
          <nav className="border-t border-line bg-white px-4 py-2 md:hidden" aria-label="Navigasi seluler">
            <Link to="/" className="block rounded-lg px-3 py-2 text-sm font-semibold text-ink" onClick={() => setMenuOpen(false)}>
              Buat Surat
            </Link>
            {isStaff ? (
              <>
                <Link
                  to="/admin/riwayat"
                  className="block rounded-lg px-3 py-2 text-sm font-semibold text-ink"
                  onClick={() => setMenuOpen(false)}
                >
                  Riwayat Surat
                </Link>
                <Link
                  to="/admin"
                  className="block rounded-lg px-3 py-2 text-sm font-semibold text-ink"
                  onClick={() => setMenuOpen(false)}
                >
                  Ruang Kerja TU
                </Link>
              </>
            ) : null}
          </nav>
        ) : null}
      </header>

      <main className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-ink-muted sm:px-6">
          <p>
            <strong className="text-ink-secondary">SIPENA</strong> · Sistem Informasi Persuratan Otomatis SMAN 2
            Wonosari
          </p>
          <p>Data personel bersumber dari master resmi sekolah.</p>
        </div>
      </footer>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Panduan Singkat</DialogTitle>
            <DialogDescription>Alur pembuatan surat di SIPENA.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 text-sm text-ink-secondary">
            <ol className="list-decimal space-y-2 pl-5">
              <li>Pilih kategori dan template surat yang sesuai.</li>
              <li>
                Jika template memerlukan personel, cari lalu pilih data resmi dari master. Surat tugas dapat memuat
                banyak guru/staf; template dengan batas personel akan menolak jumlah berlebih.
              </li>
              <li>Isi detail wajib dan periksa rentang tanggal.</li>
              <li>Periksa Ringkasan Data, lalu unduh dokumen Word atau PDF.</li>
            </ol>
            <p className="rounded-lg border border-brand-border bg-brand-soft px-3 py-2 text-[13px] text-brand">
              {isStaff
                ? 'Nomor surat manual tersedia untuk admin. Jika dikosongkan, sistem mengalokasikan nomor resmi secara otomatis.'
                : 'Sistem mengalokasikan nomor surat resmi secara otomatis saat dokumen dibuat.'}
            </p>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
