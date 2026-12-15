import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { RoleCode } from '@shared/types';
import { InternalLayout } from '@/components/layout/InternalLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Alert, Card } from '@/components/ui/Primitives';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { PublicBerandaPage } from '@/pages/PublicBerandaPage';

function lazyNamed<T extends ComponentType<Record<string, never>>>(
  loader: () => Promise<Record<string, T>>,
  exportName: string,
) {
  return lazy(() => loader().then((mod) => ({ default: mod[exportName] })));
}

const TentangPage = lazyNamed(() => import('@/pages/TentangPage'), 'TentangPage');
const LoginPage = lazyNamed(() => import('@/pages/LoginPage'), 'LoginPage');
const InternalBerandaPage = lazyNamed(
  () => import('@/pages/InternalBerandaPage'),
  'InternalBerandaPage',
);
const DashboardPage = lazyNamed(() => import('@/pages/DashboardPage'), 'DashboardPage');
const ManajemenNominasiPage = lazyNamed(
  () => import('@/pages/ManajemenNominasiPage'),
  'ManajemenNominasiPage',
);
const KategoriPage = lazyNamed(() => import('@/pages/KategoriPage'), 'KategoriPage');
const NegaraMitraPage = lazyNamed(() => import('@/pages/NegaraMitraPage'), 'NegaraMitraPage');
const UsersAdminPage = lazyNamed(() => import('@/pages/UsersAdminPage'), 'UsersAdminPage');

function PageLoadFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6 text-sm text-slate-600">
      Memuat halaman...
    </div>
  );
}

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
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F42C0] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1F06AC]"
          >
            Kembali ke Beranda Ruang Kerja
          </Link>
        </div>
      </Card>
    );
  }

  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <AuthProvider>
      <Suspense fallback={<PageLoadFallback />}>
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
            <PublicLayout lockViewport>
              <LoginPage />
            </PublicLayout>
          }
        />

        <Route
          path="/app"
          element={
            <RequireAuth>
              <InternalLayout>
                <InternalBerandaPage />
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
                <DashboardPage />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/nominasi"
          element={
            <RequireAuth>
              <InternalLayout>
                <ManajemenNominasiPage />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/kategori"
          element={
            <RequireAuth>
              <InternalLayout>
                <KategoriPage />
              </InternalLayout>
            </RequireAuth>
          }
        />
        <Route
          path="/app/negara-mitra"
          element={
            <RequireAuth>
              <InternalLayout>
                <NegaraMitraPage />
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
                  <UsersAdminPage />
                </RequireRole>
              </InternalLayout>
            </RequireAuth>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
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
