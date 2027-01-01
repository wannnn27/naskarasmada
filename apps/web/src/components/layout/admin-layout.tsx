import { cloudDemo } from '@/lib/cloud-demo';
import {
  Archive,
  BookOpen,
  Database,
  ExternalLink,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  ScrollText,
  Users,
} from 'lucide-react';
import * as React from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/brand-logo';
import { Button } from '@/components/ui/button';
import { useSession } from '@/providers/session';
import { cn } from '@/lib/utils';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
  adminOnly?: boolean;
}

const WORKSPACE_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
  {
    to: '/admin/template',
    label: 'Template Surat',
    icon: <FileText className="h-4 w-4" />,
    adminOnly: true,
  },
  { to: '/admin/riwayat', label: 'Riwayat Surat', icon: <History className="h-4 w-4" /> },
  {
    to: '/admin/arsip',
    label: 'Arsip Surat',
    icon: <Archive className="h-4 w-4" />,
    adminOnly: true,
  },
  { to: '/admin/master', label: 'Data Master', icon: <Database className="h-4 w-4" /> },
  {
    to: '/admin/pengguna',
    label: 'Pengguna',
    icon: <Users className="h-4 w-4" />,
    adminOnly: true,
  },
  {
    to: '/admin/audit',
    label: 'Log Audit',
    icon: <ScrollText className="h-4 w-4" />,
    adminOnly: true,
  },
  { to: '/admin/panduan', label: 'Panduan TU', icon: <BookOpen className="h-4 w-4" /> },
];

function NavItemLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
          isActive
            ? 'bg-white text-brand-dark shadow-card'
            : 'text-blue-50 hover:bg-white/10 hover:text-white',
        )
      }
    >
      {item.icon}
      <span>{item.label}</span>
    </NavLink>
  );
}

export function AdminLayout() {
  const { user, isAdmin, logout } = useSession();
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const toggle = React.useRef<HTMLButtonElement>(null);

  const items = WORKSPACE_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const { pathname } = useLocation();
  const current = items.find(
    (item) => pathname === item.to || (!item.end && pathname.startsWith(item.to + '/')),
  );

  const handleLogout = async () => {
    await logout();
    if (cloudDemo) {
      // Start a fresh public view after the demo admin session is cleared.
      window.location.replace('/');
      return;
    }
    navigate('/login');
  };

  return (
    <div className="admin-workspace min-h-dvh bg-page lg:flex">
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3"
      >
        Lewati navigasi
      </a>
      <aside
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            setOpen(false);
            toggle.current?.focus();
          }
        }}
        className="sticky top-0 z-30 flex flex-col gap-3 admin-sidebar lg:overflow-y-auto px-4 py-3 shadow-float lg:sticky lg:h-screen lg:w-[13.5rem] lg:shrink-0 lg:justify-between lg:gap-4 lg:px-4 lg:py-5"
      >
        <div>
          <div className="flex items-center justify-between gap-3 lg:border-b border-white/15 lg:pb-3">
            <NavLink to="/admin" className="flex items-center gap-2.5 text-white">
              <BrandLogo />
              <span className="leading-tight">
                <strong className="block text-lg font-extrabold tracking-tight">SIPENA</strong>
                <small className="block text-xs text-blue-200">
                  {isAdmin ? 'Panel Administrator' : 'Ruang Kerja TU'}
                </small>
              </span>
            </NavLink>
            <Button
              ref={toggle}
              variant="ghost"
              className="ml-auto text-white hover:bg-white/10 hover:text-white lg:hidden"
              aria-expanded={open}
              aria-controls="work-nav"
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />} Menu
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-blue-100 hover:bg-white/10 hover:text-white lg:hidden"
              onClick={handleLogout}
              aria-label="Keluar dari akun"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>

          <nav
            id="work-nav"
            onClick={(event) => {
              if (event.target instanceof Element && event.target.closest('a')) setOpen(false);
            }}
            className={cn(
              'mt-3 max-h-[70dvh] gap-1 overflow-y-auto pb-1 sm:grid-cols-2 lg:mt-5 lg:flex lg:max-h-none lg:flex-col lg:overflow-visible',
              open ? 'grid' : 'hidden',
            )}
            aria-label="Navigasi ruang kerja"
          >
            <p className="hidden px-3 pb-1 text-xs font-medium text-blue-200 lg:block">
              Ruang kerja
            </p>
            {items.map((item) => (
              <NavItemLink key={item.to} item={item} />
            ))}
            <>
              <p className="hidden px-3 pb-1 pt-3 text-xs font-medium text-blue-200 lg:block">
                Penerbitan surat
              </p>
              <NavLink
                to="/"
                className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold border border-blue-300/40 bg-blue-500/25 text-white transition-colors hover:bg-blue-500/50"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Buat surat</span>
              </NavLink>
            </>
            {import.meta.env.MODE !== 'preview' && (
              <NavLink
                to="/ubah-password"
                className="rounded-lg px-3 py-2 text-sm text-white lg:hidden"
              >
                Ganti password
              </NavLink>
            )}
          </nav>
        </div>

        <div className="hidden border-t border-white/20 pt-4 lg:block">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white">
              {user?.username.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 leading-tight">
              <strong className="block truncate text-sm text-white">{user?.username}</strong>
              <small className="block text-xs text-blue-100">{user?.role}</small>
            </span>
          </div>
          {import.meta.env.MODE !== 'preview' && (
            <NavLink
              to="/ubah-password"
              className="mt-1 block rounded-lg p-2 text-xs font-semibold text-blue-100 hover:bg-white/10"
            >
              Ganti password
            </NavLink>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 w-full justify-start border border-white/20 text-blue-50 hover:bg-white/10 hover:text-white"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" /> Keluar dari akun
          </Button>
        </div>
      </aside>

      <main id="konten" tabIndex={-1} className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-6 lg:py-5">
          <Outlet context={{ pageIcon: current?.icon }} />
        </div>
      </main>
    </div>
  );
}
