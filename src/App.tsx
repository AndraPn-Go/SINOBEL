import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ROLE_LABELS } from '@shared/constants';
import type { RoleCode } from '@shared/types';
import { InternalLayout } from '@/components/layout/InternalLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Alert, Card } from '@/components/ui/Primitives';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { LoginPage } from '@/pages/LoginPage';
import { PublicBerandaPage } from '@/pages/PublicBerandaPage';
import { TentangPage } from '@/pages/TentangPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-sm text-slate-700">
        Memeriksa sesi pengguna...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/masuk" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

function RequireRole({
  allowed,
  children,
}: {
  allowed: readonly RoleCode[];
  children: ReactNode;
}) {
  const { user } = useAuth();

  if (!user || !allowed.includes(user.role)) {
    return (
      <Card className="p-6">
        <Alert variant="error" title="Akses Ditolak">
          Peran Anda tidak memiliki wewenang untuk membuka halaman ini.
        </Alert>
        <div className="mt-4">
          <Link
            to="/app"
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#152A45]"
          >
            Kembali ke Beranda Ruang Kerja
          </Link>
        </div>
      </Card>
    );
  }

  return <>{children}</>;
}

function InternalBerandaSummary() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h1 className="font-heading text-2xl font-bold text-slate-900">
          Beranda Ruang Kerja SINOBEL
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Selamat bertugas, <span className="font-semibold text-slate-900">{user.full_name}</span>{' '}
          ({ROLE_LABELS[user.role]}). Gunakan menu navigasi di samping untuk mengakses modul kerja
          sesuai kewenangan peran Anda.
        </p>

        <div className="mt-5 flex flex-wrap gap-3">
          <Link
            to="/app/dashboard"
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#1E3A5F] px-4 py-2 text-sm font-semibold text-white hover:bg-[#152A45]"
          >
            Buka Dashboard
          </Link>
          <Link
            to="/app/nominasi"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
          >
            Buka Manajemen Nominasi
          </Link>
          <Link
            to="/app/tentang"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
          >
            Lihat Tata Kelola & Status DB
          </Link>
        </div>
      </Card>
    </div>
  );
}

function WorkspaceModuleNotice({ title, description }: { title: string; description: string }) {
  return (
    <Card className="p-6">
      <h1 className="font-heading text-2xl font-bold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-700">{description}</p>
      <div className="mt-4">
        <Link
          to="/app"
          className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
        >
          Kembali ke Beranda Ruang Kerja
        </Link>
      </div>
    </Card>
  );
}

export function AppRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route
          path="/"
          element={
            <PublicLayout>
              <PublicBerandaPage />
            </PublicLayout>
          }
        />
        <Route
          path="/tentang"
          element={
            <PublicLayout>
              <TentangPage />
            </PublicLayout>
          }
        />
        <Route
          path="/masuk"
          element={
            <PublicLayout>
              <LoginPage />
            </PublicLayout>
          }
        />

        <Route
          path="/app"
          element={
            <RequireAuth>
              <InternalLayout>
                <InternalBerandaSummary />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route path="/app/beranda" element={<Navigate to="/app" replace />} />
        <Route
          path="/app/dashboard"
          element={
            <RequireAuth>
              <InternalLayout>
                <WorkspaceModuleNotice
                  title="Dashboard Analitik"
                  description="Tampilan ringkasan KPI MOV dan distribusi kategori sedang disiapkan."
                />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/nominasi"
          element={
            <RequireAuth>
              <InternalLayout>
                <WorkspaceModuleNotice
                  title="Manajemen Nominasi"
                  description="Tampilan daftar nominasi, pemisahan instansi, dan modal verifikasi/disposisi sedang disiapkan."
                />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/kategori"
          element={
            <RequireAuth>
              <InternalLayout>
                <WorkspaceModuleNotice
                  title="Master Kategori Beasiswa"
                  description="Pengelolaan 6 skema beasiswa luar negeri ASN sedang disiapkan."
                />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/negara-mitra"
          element={
            <RequireAuth>
              <InternalLayout>
                <WorkspaceModuleNotice
                  title="Direktori Negara Mitra"
                  description="Pengelolaan negara dan lembaga donor mitra sedang disiapkan."
                />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/tentang"
          element={
            <RequireAuth>
              <InternalLayout>
                <TentangPage />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/pengguna"
          element={
            <RequireAuth>
              <InternalLayout>
                <RequireRole allowed={['ADMIN']}>
                  <WorkspaceModuleNotice
                    title="Manajemen Pengguna Internal"
                    description="Pengelolaan akun Administrator, Tim Verifikator, dan Pimpinan sedang disiapkan."
                  />
                </RequireRole>
              </InternalLayout>
            </RequireAuth>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppRoutes />
    </BrowserRouter>
  );
}
