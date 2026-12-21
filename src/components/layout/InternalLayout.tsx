import {
  BarChart3,
  BookOpen,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Home,
  Info,
  LogOut,
  Menu,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { ROLE_LABELS } from '@shared/constants';
import { NotificationBell } from '@/components/NotificationBell';
import { Badge, Button } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: LucideIcon;
  adminOnly?: boolean;
  roles?: ReadonlyArray<'ADMIN' | 'VERIFIKATOR' | 'PIMPINAN'>;
}

const INTERNAL_NAV_ITEMS: NavItem[] = [
  { to: '/app', label: 'Beranda', end: true, icon: Home },
  { to: '/app/dashboard', label: 'Dashboard', icon: BarChart3 },
  { to: '/app/nominasi', label: 'Manajemen Nominasi', icon: FileSpreadsheet },
  { to: '/app/kategori', label: 'Kategori', icon: BookOpen },
  { to: '/app/negara-mitra', label: 'Negara Mitra', icon: Globe },
  {
    to: '/app/alumni',
    label: 'Database Alumni',
    icon: GraduationCap,
    roles: ['ADMIN', 'VERIFIKATOR'],
  },
  { to: '/app/tentang', label: 'Tentang', icon: Info },
  { to: '/app/pengguna', label: 'Manajemen Pengguna', icon: Users, adminOnly: true },
];

export function InternalLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (!user) {
    return null;
  }

  const visibleNavItems = INTERNAL_NAV_ITEMS.filter((item) => {
    if (item.adminOnly && user.role !== 'ADMIN') return false;
    if (item.roles && !item.roles.includes(user.role as 'ADMIN' | 'VERIFIKATOR' | 'PIMPINAN')) {
      return false;
    }
    return true;
  });

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/akses-ktln');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[44px] items-center gap-3 rounded-lg border-l-4 px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'border-[#1F06AC] bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/15'
        : 'border-transparent text-slate-700 hover:bg-[#EEF3FD] hover:text-[#1F06AC]'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      <a
        href="#internal-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#0F42C0] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten kerja
      </a>

      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="h-1 bg-gradient-to-r from-[#1F06AC] via-[#0F42C0] to-[#5882E8]" aria-hidden="true" />
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="internal-mobile-nav"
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

            <div className="min-w-0">
              <p className="font-heading truncate text-sm font-bold text-[#1F06AC] sm:text-base">
                SINOBEL Workspace
              </p>
              <p className="truncate text-xs text-slate-600">
                Biro KTLN Kemensetneg RI
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-900">{user.full_name}</p>
              <p className="text-xs text-slate-600">
                {user.jabatan} ({user.nip_petugas_masked})
              </p>
            </div>
            <Badge tone="navy" title={ROLE_LABELS[user.role]} className="hidden sm:inline-flex">
              {user.role}
            </Badge>
            <NotificationBell />
            <Button variant="outline" size="md" onClick={handleLogout} className="px-3 sm:px-4">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Keluar</span>
            </Button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav
            id="internal-mobile-nav"
            aria-label="Navigasi seluler ruang kerja internal"
            className="border-t border-slate-200 bg-white px-4 py-3 lg:hidden"
          >
            <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 sm:hidden">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{user.full_name}</p>
                <p className="truncate text-xs text-slate-600">{user.jabatan}</p>
              </div>
              <Badge tone="navy" title={ROLE_LABELS[user.role]} className="shrink-0">
                {user.role}
              </Badge>
            </div>
            <div className="flex flex-col gap-1.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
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
            aria-label="Menu utama ruang kerja internal"
            className="sticky top-24 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
          >
            <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
              Menu Utama
            </p>
            <div className="flex flex-col gap-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
                    <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </nav>
        </aside>

        <main id="internal-main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}
