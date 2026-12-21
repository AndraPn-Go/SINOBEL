import { LogIn, LogOut, MapPin, Menu, Phone, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Primitives';
import { useOptionalAuth } from '@/context/AuthContext';

function BrandEmblem() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="h-11 w-11 shrink-0"
      aria-hidden="true"
    >
      <circle cx="20" cy="20" r="20" fill="#0F42C0" />
      <circle cx="20" cy="20" r="18.5" fill="none" stroke="#5882E8" strokeOpacity="0.45" strokeWidth="1" />
      <path
        d="M20 8L30 12.5V20C30 25.8 25.6 30.9 20 32.2C14.4 30.9 10 25.8 10 20V12.5L20 8Z"
        fill="#1F06AC"
        stroke="#E3EF4F"
        strokeWidth="2"
      />
      <path d="M15 20H25M20 15V25" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function PublicLayout({
  children,
  lockViewport = false,
  hideFooter = false,
}: {
  children: ReactNode;
  lockViewport?: boolean;
  hideFooter?: boolean;
}) {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const logout = auth?.logout ?? (async () => {});
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPeserta = user?.role === 'PESERTA';
  const workspaceTo = isPeserta ? '/peserta/dashboard' : '/app';
  const workspaceLabel = isPeserta ? 'Dashboard Peserta' : 'Ruang Kerja';

  const handleLogout = async () => {
    const wasPeserta = user?.role === 'PESERTA';
    await logout();
    setMobileMenuOpen(false);
    navigate(wasPeserta ? '/peserta/masuk' : '/akses-ktln');
  };

  const centerNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-[30px] items-center rounded-full px-3.5 py-0.5 text-xs font-semibold transition-colors ${
      isActive
        ? 'bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
        : 'text-slate-700 hover:bg-[#EEF3FD] hover:text-[#1F06AC]'
    }`;

  const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#0F42C0] text-white'
        : 'text-slate-700 hover:bg-[#EEF3FD] hover:text-[#1F06AC]'
    }`;

  return (
    <div
      className={`flex flex-col bg-slate-50 text-slate-900 ${
        lockViewport ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[#0F42C0] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      <header className="pointer-events-none sticky top-0 z-40 px-4 py-3 sm:px-6 lg:px-8">
        <div className="brand-pill-nav pointer-events-auto mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-full px-3 py-2 sm:px-5">
          <div className="flex items-center justify-self-start">
            <Link
              to="/"
              aria-label="Beranda SINOBEL Biro KTLN Kemensetneg RI"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-[1.03]"
            >
              <BrandEmblem />
            </Link>
          </div>

          <div className="flex flex-col items-center justify-self-center text-center">
            <Link
              to="/"
              className="font-heading text-base font-bold leading-tight tracking-wider text-[#1F06AC] sm:text-lg"
            >
              SINOBEL
            </Link>
            <nav
              aria-label="Navigasi portal publik"
              className="mt-1 hidden items-center justify-center gap-1 md:flex"
            >
              <NavLink to="/" end className={centerNavLinkClass}>
                Beranda
              </NavLink>
              <NavLink to="/tentang" className={centerNavLinkClass}>
                Tentang
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center justify-self-end gap-2">
            <div className="hidden items-center gap-2 md:flex">
              {user ? (
                <>
                  <NavLink
                    to={workspaceTo}
                    className={({ isActive }) =>
                      `inline-flex min-h-[44px] items-center rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                        isActive
                          ? 'bg-[#0F42C0] text-white'
                          : 'text-slate-700 hover:bg-[#EEF3FD] hover:text-[#1F06AC]'
                      }`
                    }
                  >
                    {workspaceLabel}
                  </NavLink>
                  <Button
                    variant="outline"
                    size="md"
                    onClick={handleLogout}
                    className="rounded-full"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Keluar</span>
                  </Button>
                </>
              ) : (
                <NavLink
                  to="/peserta/masuk"
                  className={({ isActive }) =>
                    `inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold shadow-sm shadow-[#1F06AC]/20 transition-colors ${
                      isActive
                        ? 'border-[#120B59] bg-[#120B59] text-white'
                        : 'border-[#0F42C0] bg-[#0F42C0] text-white hover:border-[#1F06AC] hover:bg-[#1F06AC]'
                    }`
                  }
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  <span>Masuk / Daftar</span>
                </NavLink>
              )}
            </div>

            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="public-mobile-nav"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-100 md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
              <span>Menu</span>
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <nav
            id="public-mobile-nav"
            aria-label="Navigasi seluler portal publik"
            className="pointer-events-auto mx-auto mt-2 max-w-6xl rounded-3xl border border-slate-200/90 bg-white/95 px-4 py-3 shadow-xl shadow-slate-950/15 backdrop-blur-md md:hidden"
          >
            <div className="flex flex-col gap-2">
              <NavLink
                to="/"
                end
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavLinkClass}
              >
                Beranda
              </NavLink>
              <NavLink
                to="/tentang"
                onClick={() => setMobileMenuOpen(false)}
                className={mobileNavLinkClass}
              >
                Tentang
              </NavLink>
              {user ? (
                <>
                  <NavLink
                    to={workspaceTo}
                    onClick={() => setMobileMenuOpen(false)}
                    className={mobileNavLinkClass}
                  >
                    {workspaceLabel}
                  </NavLink>
                  <Button
                    variant="outline"
                    onClick={handleLogout}
                    className="w-full justify-start rounded-full"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Keluar</span>
                  </Button>
                </>
              ) : (
                <NavLink
                  to="/peserta/masuk"
                  onClick={() => setMobileMenuOpen(false)}
                  className={mobileNavLinkClass}
                >
                  Masuk / Daftar
                </NavLink>
              )}
            </div>
          </nav>
        ) : null}
      </header>

      <main
        id="main-content"
        className={
          lockViewport
            ? 'relative flex flex-1 flex-col overflow-hidden'
            : hideFooter
              ? 'relative flex flex-1 flex-col'
              : 'flex-1'
        }
      >
        {children}
      </main>

      {!lockViewport && !hideFooter ? (
        <footer className="bg-[#120B59] text-slate-200">
        <div
          className="h-1 bg-gradient-to-r from-[#1F06AC] via-[#0F42C0] to-[#5882E8]"
          aria-hidden="true"
        />
        <div className="mx-auto max-w-6xl px-4 py-9 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:items-start">
            <div className="space-y-3 md:col-span-5">
              <div className="flex items-center gap-3.5">
                <BrandEmblem />
                <div>
                  <p className="font-heading text-base font-bold tracking-wider text-white">
                    SINOBEL
                  </p>
                  <p className="text-xs text-slate-300">
                    Biro KTLN · Kementerian Sekretariat Negara RI
                  </p>
                </div>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-slate-300">
                Sistem Informasi Nominasi dan Verifikasi Beasiswa Luar Negeri ASN.
              </p>
            </div>

            <div className="space-y-2.5 text-xs text-slate-200 md:col-span-4">
              <p className="font-heading text-xs font-semibold uppercase tracking-wider text-[#E3EF4F]">
                Lokasi & Kontak Resmi
              </p>
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#E3EF4F]" aria-hidden="true" />
                <p className="leading-relaxed">
                  Gedung Kementerian Sekretariat Negara RI, Jl. Veteran III No. 9, Jakarta Pusat
                  10110
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-[#E3EF4F]" aria-hidden="true" />
                <p>(021) 3845627</p>
              </div>
            </div>

            <nav
              aria-label="Navigasi footer portal publik"
              className="flex flex-wrap items-center gap-2 text-sm md:col-span-3 md:justify-end"
            >
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center rounded-full px-4 font-medium text-slate-200 transition-colors hover:bg-[#1F06AC] hover:text-white"
              >
                Beranda
              </Link>
              <Link
                to="/tentang"
                className="inline-flex min-h-[44px] items-center rounded-full px-4 font-medium text-slate-200 transition-colors hover:bg-[#1F06AC] hover:text-white"
              >
                Tentang
              </Link>
              {user ? (
                <Link
                  to={workspaceTo}
                  className="inline-flex min-h-[44px] items-center rounded-full bg-[#E3EF4F] px-5 font-semibold text-[#0F172A] transition-colors hover:bg-[#D7E535]"
                >
                  {workspaceLabel}
                </Link>
              ) : null}
            </nav>
          </div>

          <div className="mt-7 flex flex-col gap-2 border-t border-[#5882E8]/25 pt-5 text-xs text-slate-300 sm:flex-row sm:items-center sm:justify-between">
            <p>
              &copy; {new Date().getFullYear()} SINOBEL. Biro Kerja Sama Teknik Luar Negeri
              Kemensetneg RI.
            </p>
            <p className="font-medium text-[#E3EF4F]">UU PDP No. 27/2022 · Tata Kelola SPBE</p>
          </div>
        </div>
      </footer>
      ) : null}
    </div>
  );
}
