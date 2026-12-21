import {
  Bell,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { NotificationBell } from '@/components/NotificationBell';
import { Badge, Button } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';

interface PesertaNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const PESERTA_NAV_ITEMS: readonly PesertaNavItem[] = [
  { to: '/peserta/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/peserta/opsi-beasiswa', label: 'Opsi Beasiswa', icon: GraduationCap },
  { to: '/peserta/tracking', label: 'Tracking Pemberkasan', icon: ClipboardCheck },
  { to: '/peserta/notifikasi', label: 'Notifikasi', icon: Bell },
  { to: '/peserta/pengaturan', label: 'Pengaturan', icon: Settings },
];

export function PesertaLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) {
    return null;
  }

  const identityText = user.email ?? user.username;
  const displayName = user.full_name || identityText;
  const initials = displayName.trim().slice(0, 2).toUpperCase();

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/peserta/masuk', { replace: true });
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-3 rounded-xl border-l-4 px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'border-[#1F06AC] bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/15'
        : 'border-transparent text-slate-700 hover:bg-[#EEF3FD] hover:text-[#1F06AC]'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a
        href="#peserta-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#0F42C0] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten peserta
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div
          className="h-1 bg-gradient-to-r from-[#1F06AC] via-[#0F42C0] to-[#5882E8]"
          aria-hidden="true"
        />
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="peserta-mobile-nav"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-medium text-slate-900 hover:bg-slate-100 sm:gap-2 sm:px-3 lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
              <span>Menu</span>
            </button>

            <Link
              to="/"
              className="font-heading truncate text-sm font-bold tracking-wider text-[#1F06AC] sm:text-base"
            >
              SINOBEL
            </Link>
            <Badge tone="info" className="hidden sm:inline-flex">
              Portal Peserta
            </Badge>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-2.5 sm:flex">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={`Foto ${displayName}`}
                  className="h-9 w-9 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0F42C0] text-xs font-bold text-white">
                  {initials}
                </span>
              )}
              <div className="text-right">
                <p className="text-sm font-semibold text-slate-900">{displayName}</p>
                <p className="text-xs text-slate-600">{identityText}</p>
              </div>
            </div>
            <NotificationBell viewAllPath="/peserta/notifikasi" />
            <Button
              variant="outline"
              size="sm"
              onClick={handleLogout}
              className="rounded-full px-3 sm:px-4"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Keluar</span>
            </Button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav
            id="peserta-mobile-nav"
            aria-label="Navigasi seluler portal peserta"
            className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden"
          >
            <div className="mb-3 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:hidden">
              {user.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={`Foto ${displayName}`}
                  className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F42C0] text-xs font-bold text-white">
                  {initials}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
                <p className="truncate text-xs text-slate-600">{identityText}</p>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              {PESERTA_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={navLinkClass}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </nav>
        ) : null}
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <aside className="hidden w-64 shrink-0 lg:block">
          <nav
            aria-label="Menu utama portal peserta"
            className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm"
          >
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Menu Peserta
            </p>
            <div className="flex flex-col gap-1">
              {PESERTA_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} className={navLinkClass}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </nav>
        </aside>

        <main id="peserta-main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
