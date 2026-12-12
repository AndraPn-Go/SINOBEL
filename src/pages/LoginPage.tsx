import { LockKeyhole, Shield } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { PublicTrackerCard } from '@/components/PublicTrackerCard';
import { Alert, Button, Card, Input } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';

interface LocationState {
  from?: {
    pathname?: string;
  };
}

export function LoginPage() {
  const { user, loading: authLoading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const redirectTarget =
    state?.from?.pathname && state.from.pathname.startsWith('/app')
      ? state.from.pathname
      : '/app';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!authLoading && user) {
    return <Navigate to={redirectTarget} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedUsername = username.trim();

    if (!trimmedUsername || !password) {
      setErrorMessage('Username dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await login(trimmedUsername, password);
      navigate(redirectTarget, { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal menghubungi layanan autentikasi lokal.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <Card className="p-6 sm:p-8">
            <div className="space-y-6">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#1E3A5F] text-white">
                  <LockKeyhole className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h1 className="font-heading text-2xl font-bold text-slate-900">
                    Masuk Ruang Kerja Internal
                  </h1>
                  <p className="mt-1 text-sm text-slate-700">
                    Akses terbatas bagi petugas terdaftar Biro KTLN Kemensetneg RI (Administrator,
                    Tim Verifikator, dan Pimpinan Biro KTLN).
                  </p>
                </div>
              </div>

              {errorMessage ? (
                <Alert variant="error" title="Autentikasi Gagal">
                  {errorMessage}
                </Alert>
              ) : null}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <Input
                  id="login-username"
                  name="username"
                  label="Nama Pengguna (Username)"
                  placeholder="Masukkan username akun dinas"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  required
                />

                <Input
                  id="login-password"
                  name="password"
                  type="password"
                  label="Kata Sandi"
                  placeholder="Masukkan kata sandi"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />

                <Button type="submit" loading={submitting} className="w-full">
                  {submitting ? 'Memverifikasi Sesi...' : 'Masuk ke Sistem'}
                </Button>
              </form>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Shield className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                  <span>Ketentuan Sesi & Keamanan Akun</span>
                </div>
                <p className="mt-1.5">
                  Sesi menggunakan cookie server HttpOnly (batas diam 60 menit, batas mutlak 8
                  jam). Pengelolaan akun internal dan pengaturan ulang peran hanya dilakukan oleh
                  Administrator melalui menu Manajemen Pengguna.
                </p>
              </div>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-6">
          <PublicTrackerCard variant="solid" />
        </div>
      </div>
    </div>
  );
}
