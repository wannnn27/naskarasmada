import {
  Archive,
  BookOpen,
  Database,
  ExternalLink,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Users,
} from 'lucide-react';
import * as React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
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
  { to: '/admin/riwayat', label: 'Riwayat Surat', icon: <History className="h-4 w-4" /> },
  { to: '/admin/arsip', label: 'Arsip Surat', icon: <Archive className="h-4 w-4" />, adminOnly: true },
  { to: '/admin/template', label: 'Template Surat', icon: <FileText className="h-4 w-4" />, adminOnly: true },
  { to: '/admin/master', label: 'Data Master', icon: <Database className="h-4 w-4" /> },
  { to: '/admin/pengguna', label: 'Pengguna', icon: <Users className="h-4 w-4" />, adminOnly: true },
  { to: '/admin/audit', label: 'Log Audit', icon: <ScrollText className="h-4 w-4" />, adminOnly: true },
  { to: '/admin/panduan', label: 'Panduan TU', icon: <BookOpen className="h-4 w-4" /> },
];

function NavItemLink({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        cn(
          'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors',
          isActive
            ? 'bg-white/15 text-white shadow-inner'
            : 'text-blue-50/90 hover:bg-white/10 hover:text-white',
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

  const items = WORKSPACE_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-page lg:flex">
      <aside className="sticky top-0 z-30 flex flex-col gap-3 bg-[linear-gradient(168deg,#0f1e33_0%,#163159_56%,#1d4ed8_100%)] px-4 py-3 shadow-float lg:sticky lg:h-screen lg:w-[264px] lg:shrink-0 lg:justify-between lg:gap-6 lg:px-4 lg:py-5">
        <div>
          <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-3">
            <NavLink to="/admin" className="flex items-center gap-2.5 text-white">
              <BrandLogo />
              <span className="leading-tight">
                <strong className="block text-sm font-extrabold tracking-wide">SIPENA</strong>
                <small className="block text-[11.5px] text-blue-200">
                  {isAdmin ? 'Panel Administrator' : 'Ruang Kerja TU'}
                </small>
              </span>
            </NavLink>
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

          <nav className="mt-3 flex gap-1 overflow-x-auto pb-1 lg:mt-5 lg:flex-col lg:overflow-visible" aria-label="Navigasi ruang kerja">
            <p className="hidden px-3 pb-1 text-[10.5px] font-bold uppercase tracking-[0.16em] text-blue-300 lg:block">
              Workspace
            </p>
            {items.map((item) => (
              <NavItemLink key={item.to} item={item} />
            ))}
            <p className="hidden px-3 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-[0.16em] text-blue-300 lg:block">
              Pindah workspace
            </p>
            <NavLink
              to="/"
              className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-blue-50/90 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Buka aplikasi surat</span>
            </NavLink>
          </nav>
        </div>

        <div className="hidden rounded-xl border border-white/15 bg-white/10 p-3 lg:block">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-sm font-bold text-white">
              {user?.username.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 leading-tight">
              <strong className="block truncate text-[13px] text-white">{user?.username}</strong>
              <small className="block text-[11px] uppercase tracking-wide text-blue-200">{user?.role}</small>
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3 w-full justify-start border border-white/20 text-blue-50 hover:bg-white/10 hover:text-white"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4" /> Keluar dari akun
          </Button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
