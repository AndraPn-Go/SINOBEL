import { LogIn, LogOut, Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Primitives';
import { useOptionalAuth } from '@/context/AuthContext';

function BrandEmblem() {
  return (
    <svg
      viewBox="0 0 36 36"
      className="h-9 w-9 shrink-0"
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="8" fill="#1E3A5F" />
      <path
        d="M18 6L28 10.5V18C28 23.8 23.6 28.9 18 30.2C12.4 28.9 8 23.8 8 18V10.5L18 6Z"
        fill="none"
        stroke="#D9A441"
        strokeWidth="2"
      />
      <path d="M13 18H23M18 13V23" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function PublicLayout({ children }: { children: ReactNode }) {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const logout = auth?.logout ?? (async () => {});
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/masuk');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-[44px] items-center rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-[#1E3A5F] text-white'
        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#1E3A5F] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      <div className="bg-[#0F172A] text-slate-100">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-1.5 text-xs sm:px-6 lg:px-8">
          <span className="font-medium">
            Kementerian Sekretariat Negara Republik Indonesia
          </span>
          <span className="hidden sm:inline text-slate-300">
            Biro Kerja Sama Teknik Luar Negeri (Biro KTLN)
          </span>
        </div>
      </div>

      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex min-h-[44px] items-center gap-3 rounded-lg pr-2 text-slate-900"
          >
            <BrandEmblem />
            <div className="min-w-0">
              <span className="font-heading block text-base font-bold tracking-tight text-[#0F172A]">
                SINOBEL
              </span>
              <span className="block truncate text-xs text-slate-600">
                Biro KTLN Kemensetneg RI
              </span>
            </div>
          </Link>

          <nav aria-label="Navigasi portal publik" className="hidden items-center gap-2 md:flex">
            <NavLink to="/" end className={navLinkClass}>
              Beranda
            </NavLink>
            <NavLink to="/tentang" className={navLinkClass}>
              Tentang
            </NavLink>
            {user ? (
              <>
                <NavLink to="/app" className={navLinkClass}>
                  Ruang Kerja
                </NavLink>
                <Button variant="outline" size="md" onClick={handleLogout}>
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Keluar</span>
                </Button>
              </>
            ) : (
              <NavLink
                to="/masuk"
                className={({ isActive }) =>
                  `inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-[#1E3A5F] bg-[#1E3A5F] text-white hover:bg-[#152A45]'
                  }`
                }
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Masuk</span>
              </NavLink>
            )}
          </nav>

          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 hover:bg-slate-100 md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
            <span>Menu</span>
          </button>
        </div>

        {mobileMenuOpen ? (
          <nav
            id="public-mobile-nav"
            aria-label="Navigasi seluler portal publik"
            className="border-t border-slate-200 bg-white px-4 py-3 md:hidden"
          >
            <div className="flex flex-col gap-2">
              <NavLink
                to="/"
                end
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkClass}
              >
                Beranda
              </NavLink>
              <NavLink
                to="/tentang"
                onClick={() => setMobileMenuOpen(false)}
                className={navLinkClass}
              >
                Tentang
              </NavLink>
              {user ? (
                <>
                  <NavLink
                    to="/app"
                    onClick={() => setMobileMenuOpen(false)}
                    className={navLinkClass}
                  >
                    Ruang Kerja
                  </NavLink>
                  <Button
                    variant="outline"
                    onClick={handleLogout}
                    className="w-full justify-start"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span>Keluar</span>
                  </Button>
                </>
              ) : (
                <NavLink
                  to="/masuk"
                  onClick={() => setMobileMenuOpen(false)}
                  className={navLinkClass}
                >
                  Masuk
                </NavLink>
              )}
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6 md:flex-row md:items-start md:justify-between lg:px-8">
          <div className="max-w-xl space-y-2">
            <p className="font-heading text-sm font-bold text-[#0F172A]">
              SINOBEL | Biro KTLN Kemensetneg RI
            </p>
            <p className="text-sm leading-relaxed text-slate-700">
              Sistem Informasi Nominasi dan Verifikasi Beasiswa Luar Negeri ASN pada Biro Kerja Sama
              Teknik Luar Negeri, Kementerian Sekretariat Negara Republik Indonesia.
            </p>
            <p className="text-xs leading-relaxed text-slate-600">
              Pelindungan data kepegawaian ASN berpedoman pada UU No. 27 Tahun 2022 tentang
              Pelindungan Data Pribadi (UU PDP) dan prinsip tata kelola Sistem Pemerintahan Berbasis
              Elektronik (SPBE).
            </p>
          </div>

          <div className="flex flex-wrap gap-3 text-sm">
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            >
              Beranda
            </Link>
            <Link
              to="/tentang"
              className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            >
              Tentang
            </Link>
            {user ? (
              <Link
                to="/app"
                className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-medium text-[#1E3A5F] hover:bg-slate-100"
              >
                Ruang Kerja
              </Link>
            ) : (
              <Link
                to="/masuk"
                className="inline-flex min-h-[44px] items-center rounded-lg px-3 font-medium text-[#1E3A5F] hover:bg-slate-100"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
