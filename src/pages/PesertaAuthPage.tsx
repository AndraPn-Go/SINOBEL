import { GraduationCap, LogIn, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, Input } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';

type PesertaAuthTab = 'login' | 'register';

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PesertaAuthPage() {
  const { user, loading: authLoading, loginPeserta, registerPeserta } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<PesertaAuthTab>('login');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');

  if (!authLoading && user) {
    return <Navigate to={user.role === 'PESERTA' ? '/peserta/dashboard' : '/app'} replace />;
  }

  const switchTab = (nextTab: PesertaAuthTab) => {
    setActiveTab(nextTab);
    setErrorMessage(null);
  };

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = loginEmail.trim();

    if (!SIMPLE_EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMessage('Masukkan alamat email yang valid.');
      return;
    }
    if (!loginPassword) {
      setErrorMessage('Kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const signedIn = await loginPeserta(trimmedEmail, loginPassword);
      navigate(signedIn.role === 'PESERTA' ? '/peserta/dashboard' : '/app', { replace: true });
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

  const handleRegisterSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedEmail = regEmail.trim();

    if (!SIMPLE_EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMessage('Masukkan alamat email yang valid.');
      return;
    }
    if (regPassword.replace(/\s+/g, '').length < 8) {
      setErrorMessage('Kata sandi minimal 8 karakter.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      await registerPeserta({
        email: trimmedEmail,
        password: regPassword,
      });
      navigate('/peserta/dashboard', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Gagal mendaftarkan akun peserta. Silakan coba lagi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex flex-1 items-center justify-center bg-[radial-gradient(circle_at_18%_20%,rgba(88,130,232,0.18),transparent_48%),radial-gradient(circle_at_84%_80%,rgba(31,6,172,0.14),transparent_48%)] px-4 py-8 sm:px-6">
      <div className="w-full max-w-md">
        <Card className="rounded-3xl border-[#5882E8]/35 bg-white p-6 shadow-[0_24px_56px_-18px_rgba(31,6,172,0.22)] sm:p-7">
          <div className="space-y-5">
            <div className="text-center">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF3FD] text-[#0F42C0] ring-1 ring-[#5882E8]/30">
                <GraduationCap className="h-6 w-6" aria-hidden="true" />
              </span>
              <h1 className="font-heading mt-3 text-xl font-bold text-slate-900 sm:text-2xl">
                Portal Akun Peserta
              </h1>
              <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                Masuk atau buat akun peserta memakai email dan kata sandi.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Pilihan akses akun peserta"
              className="grid grid-cols-2 gap-1.5 rounded-full border border-slate-200 bg-slate-100 p-1"
            >
              <button
                type="button"
                role="tab"
                id="peserta-tab-login"
                aria-selected={activeTab === 'login'}
                aria-controls="peserta-panel-login"
                onClick={() => switchTab('login')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors ${
                  activeTab === 'login'
                    ? 'bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
                    : 'text-slate-700 hover:text-[#1F06AC]'
                }`}
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>Masuk</span>
              </button>
              <button
                type="button"
                role="tab"
                id="peserta-tab-register"
                aria-selected={activeTab === 'register'}
                aria-controls="peserta-panel-register"
                onClick={() => switchTab('register')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors ${
                  activeTab === 'register'
                    ? 'bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
                    : 'text-slate-700 hover:text-[#1F06AC]'
                }`}
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Daftar Akun</span>
              </button>
            </div>

            {errorMessage ? (
              <Alert
                variant="error"
                title={activeTab === 'login' ? 'Masuk Gagal' : 'Pendaftaran Gagal'}
              >
                {errorMessage}
              </Alert>
            ) : null}

            {activeTab === 'login' ? (
              <form
                id="peserta-panel-login"
                role="tabpanel"
                aria-labelledby="peserta-tab-login"
                onSubmit={handleLoginSubmit}
                noValidate
                className="space-y-4"
              >
                <Input
                  id="peserta-login-email"
                  name="email"
                  type="email"
                  label="Email"
                  placeholder="nama@instansi.go.id"
                  value={loginEmail}
                  onChange={(event) => setLoginEmail(event.target.value)}
                  autoComplete="email"
                  required
                />

                <Input
                  id="peserta-login-password"
                  name="password"
                  type="password"
                  label="Kata Sandi"
                  placeholder="Masukkan kata sandi"
                  value={loginPassword}
                  onChange={(event) => setLoginPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />

                <Button type="submit" loading={submitting} className="w-full rounded-full">
                  {submitting ? 'Memverifikasi Sesi...' : 'Masuk ke Halaman Peserta'}
                </Button>
              </form>
            ) : (
              <form
                id="peserta-panel-register"
                role="tabpanel"
                aria-labelledby="peserta-tab-register"
                onSubmit={handleRegisterSubmit}
                noValidate
                className="space-y-4"
              >
                <Input
                  id="peserta-reg-email"
                  name="email"
                  type="email"
                  label="Email"
                  placeholder="nama@instansi.go.id"
                  value={regEmail}
                  onChange={(event) => setRegEmail(event.target.value)}
                  autoComplete="email"
                  required
                />

                <Input
                  id="peserta-reg-password"
                  name="password"
                  type="password"
                  label="Kata Sandi"
                  placeholder="Minimal 8 karakter"
                  value={regPassword}
                  onChange={(event) => setRegPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />

                <Button type="submit" loading={submitting} className="w-full rounded-full">
                  {submitting ? 'Mendaftarkan Akun...' : 'Daftar & Masuk'}
                </Button>
              </form>
            )}

            <p className="border-t border-slate-200/80 pt-3.5 text-center text-xs text-slate-600">
              Data akun peserta dilindungi sesuai UU PDP No. 27 Tahun 2022.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
