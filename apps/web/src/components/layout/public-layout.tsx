import { CalendarDays, HelpCircle, LogOut, Menu, UserRound } from 'lucide-react';
import * as React from 'react';
import { Navigate, Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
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
import { todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';

export function PublicLayout() {
  const { user, isStaff, logout } = useSession();
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);

  const [date, setDate] = React.useState(todayIso);
  React.useEffect(() => {
    const timer = window.setInterval(() => setDate(todayIso()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (user?.mustChangePassword) return <Navigate to="/ubah-password" replace />;
  return (
    <div className="public-portal flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex min-h-16 w-full max-w-[82rem] lg:px-[4vw] items-center justify-between gap-1 px-3 py-2.5 sm:gap-3 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandLogo />
            <span className="leading-tight">
              <strong className="block text-lg font-extrabold tracking-tight text-ink">
                SIPENA
              </strong>
              <small className="hidden min-[360px]:block whitespace-nowrap text-xs text-ink-muted">
                SMAN 2 Wonosari
              </small>
            </span>
          </Link>

          {isStaff && (
            <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
              <NavLink
                to="/admin/riwayat"
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-brand-soft text-brand'
                      : 'text-ink-secondary hover:bg-muted hover:text-ink',
                  )
                }
              >
                Riwayat Surat
              </NavLink>
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  cn(
                    'rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                    isActive
                      ? 'bg-brand-soft text-brand'
                      : 'text-ink-secondary hover:bg-muted hover:text-ink',
                  )
                }
              >
                Ruang Kerja TU
              </NavLink>
            </nav>
          )}

          <div className="flex items-center gap-0 sm:gap-2">
            {!isStaff && (
              <time
                dateTime={date}
                className="mr-2 hidden items-center gap-2 border-r border-line pr-4 text-sm text-ink-secondary md:flex"
              >
                <CalendarDays className="h-4 w-4 text-brand" aria-hidden="true" />
                {new Intl.DateTimeFormat('id-ID', {
                  dateStyle: 'full',
                  timeZone: 'Asia/Jakarta',
                }).format(new Date(date))}
              </time>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="max-sm:w-9 max-sm:px-0"
              aria-label="Panduan penggunaan"
              onClick={() => setHelpOpen(true)}
            >
              <HelpCircle className="h-4 w-4" />
              <span className="hidden sm:inline">Panduan</span>
            </Button>
            {!user && (
              <Button asChild size="sm">
                <Link to="/login">
                  {import.meta.env.MODE === 'preview' ? 'Demo Admin' : 'Masuk TU'}
                </Link>
              </Button>
            )}
            {user ? (
              <>
                <span className="hidden max-w-52 items-center gap-2 rounded-lg border border-line bg-subtle px-2.5 py-1.5 text-xs xl:flex">
                  <UserRound className="h-3.5 w-3.5 text-brand" />
                  <span className="truncate font-semibold text-ink">{user.username}</span>
                  <span className="rounded bg-brand-soft px-1.5 py-0.5 text-[10px] font-bold text-brand">
                    {user.role}
                  </span>
                </span>
                <Button variant="secondary" size="sm" aria-label="Keluar" onClick={handleLogout}>
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Keluar</span>
                </Button>
              </>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              onClick={() => setMenuOpen((value) => !value)}
              aria-label={menuOpen ? 'Tutup navigasi' : 'Buka navigasi'}
              aria-expanded={menuOpen}
            >
              <Menu className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            className="border-t border-line bg-white px-4 py-2 md:hidden"
            aria-label="Navigasi seluler"
          >
            <Link
              to="/panduan"
              className="block rounded-lg px-3 py-2 text-sm font-semibold text-ink"
              onClick={() => setMenuOpen(false)}
            >
              Panduan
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
        <div className="mx-auto w-full max-w-[82rem] lg:px-[4vw] px-3 py-3 sm:px-6 lg:py-[clamp(12px,2vh,32px)]">
          <Outlet />
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex w-full max-w-[82rem] lg:px-[4vw] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-ink-muted sm:px-6 lg:text-sm">
          <p>
            © {date.slice(0, 4)} <strong className="text-ink">SMAN 2 Wonosari</strong>
          </p>
          <p>SIPENA · Sistem Informasi Persuratan Otomatis</p>
        </div>
      </footer>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Panduan Singkat</DialogTitle>
            <DialogDescription>Alur pembuatan surat di SIPENA.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3 text-sm text-ink-secondary">
            <details className="group border-b border-line pb-3" open>
              <summary className="cursor-pointer font-semibold text-brand">
                Bagaimana cara membuat surat?
              </summary>
              <ol className="mt-3 list-decimal space-y-2 pl-5">
                <li>Pilih kategori dan jenis surat.</li>
                {isStaff && <li>Jika diperlukan, cari dan pilih personel dari data sekolah.</li>}
                <li>Isi detail wajib dan periksa tanggal surat.</li>
                <li>Periksa dan koreksi surat di pratinjau, lalu unduh Word atau PDF.</li>
              </ol>
            </details>
            <details className="border-b border-line pb-3">
              <summary className="cursor-pointer font-semibold text-brand">
                Bagaimana dengan surat guru atau siswa?
              </summary>
              <p className="mt-2">
                {isStaff
                  ? 'Pilih Guru & Staf atau Siswa / Murid. Cari nama personel dan cocokkan identitasnya sebelum melanjutkan.'
                  : 'Pilih kategori dan isi identitas sesuai dokumen kamu. Hubungi Tata Usaha jika memerlukan bantuan.'}
              </p>
            </details>
            <details className="border-b border-line pb-3">
              <summary className="cursor-pointer font-semibold text-brand">
                Bagaimana cara mendapatkan nomor surat?
              </summary>
              <p className="mt-2">
                Sistem memberikan nomor resmi saat surat dibuat.
                {isStaff && ' Administrator juga dapat memasukkan nomor secara manual.'}
              </p>
            </details>
            <Link
              to="/panduan"
              className="inline-block font-semibold text-brand underline underline-offset-4"
              onClick={() => setHelpOpen(false)}
            >
              Baca panduan lengkap
            </Link>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </div>
  );
}
