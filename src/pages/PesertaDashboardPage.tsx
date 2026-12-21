import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  Megaphone,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { PesertaOverviewDTO } from '@shared/types';
import {
  Alert,
  Badge,
  Card,
  GlassCard,
  StatusBadge,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch } from '@/lib/api';

export function PesertaDashboardPage() {
  const { user } = useAuth();
  const [overview, setOverview] = useState<PesertaOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiFetch<PesertaOverviewDTO>('/api/peserta/overview');
      setOverview(data);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Gagal memuat ringkasan dashboard peserta.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const activeApp = overview?.active_application ?? null;

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <Badge tone="navy">
              <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
              Portal Peserta Biro KTLN
            </Badge>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
              Selamat Datang, {user?.full_name || user?.email || 'Peserta ASN'}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-700">
              Pantau pengumuman resmi, kelengkapan profil kepegawaian, pilihan program beasiswa
              luar negeri, dan progres verifikasi berkas Anda dalam satu tempat.
            </p>
          </div>
          <Link
            to="/peserta/opsi-beasiswa"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0F42C0] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1F06AC]"
          >
            <span>Lihat Opsi Beasiswa</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Ringkasan"
          onRetry={() => void loadOverview()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="flex flex-col justify-between p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF3FD] text-[#0F42C0]">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <Badge tone={overview?.profile_complete ? 'success' : 'warning'}>
                {loading
                  ? 'Memuat...'
                  : overview?.profile_complete
                    ? 'Lengkap'
                    : 'Perlu Dilengkapi'}
              </Badge>
            </div>
            <h2 className="font-heading text-base font-bold text-slate-900">Profil Kepegawaian</h2>
            <p className="text-xs leading-relaxed text-slate-600">
              {overview?.profile_complete
                ? 'Nama lengkap, NIP 18 digit, nomor WhatsApp, dan instansi telah terisi.'
                : 'Lengkapi Nama, NIP 18 digit, No. WA, dan Asal Instansi sebelum mengajukan berkas.'}
            </p>
          </div>
          <Link
            to="/peserta/pengaturan"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F42C0] hover:underline"
          >
            <span>Buka Pengaturan Profil</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Card>

        <Card className="flex flex-col justify-between p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF3FD] text-[#0F42C0]">
                <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              {activeApp ? (
                <StatusBadge status={activeApp.status_alur} />
              ) : (
                <Badge tone="neutral">Belum Mengajukan</Badge>
              )}
            </div>
            <h2 className="font-heading text-base font-bold text-slate-900">
              Pengajuan {overview?.tahun_anggaran ?? new Date().getFullYear()}
            </h2>
            {activeApp ? (
              <div className="space-y-0.5 text-xs leading-relaxed text-slate-700">
                <p className="font-semibold text-slate-900">{activeApp.kategori_nama}</p>
                <p>
                  {activeApp.negara_nama} - <span className="font-mono">{activeApp.nomor_surat}</span>
                </p>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-slate-600">
                Anda berhak mengajukan 1 kategori beasiswa untuk tahun anggaran ini.
              </p>
            )}
          </div>
          <Link
            to={activeApp ? '/peserta/tracking' : '/peserta/opsi-beasiswa'}
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F42C0] hover:underline"
          >
            <span>{activeApp ? 'Lacak Progres Berkas' : 'Pilih Kategori Beasiswa'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Card>

        <Card className="flex flex-col justify-between p-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF3FD] text-[#0F42C0]">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </span>
              <Badge tone={(overview?.unread_notifications ?? 0) > 0 ? 'navy' : 'neutral'}>
                {loading ? '...' : `${overview?.unread_notifications ?? 0} Belum Dibaca`}
              </Badge>
            </div>
            <h2 className="font-heading text-base font-bold text-slate-900">Notifikasi Terkini</h2>
            <p className="text-xs leading-relaxed text-slate-600">
              Pemberitahuan otomatis untuk permintaan revisi, verifikasi, disposisi, hingga
              pengesahan akhir berkas Anda.
            </p>
          </div>
          <Link
            to="/peserta/notifikasi"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F42C0] hover:underline"
          >
            <span>Buka Kotak Notifikasi</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex items-center gap-2.5 border-b border-slate-200 pb-4">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1F06AC] text-[#E3EF4F]">
            <Megaphone className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-lg font-bold text-slate-900">Pengumuman Resmi</h2>
            <p className="text-xs text-slate-600">
              Informasi penting dari Biro KTLN terkait tata cara pengajuan dan ketentuan kuota.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {(overview?.announcements ?? []).map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="info">{item.tag}</Badge>
                  <span className="text-[11px] font-medium text-slate-500">{item.dateLabel}</span>
                </div>
                <h3 className="font-heading text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="text-xs leading-relaxed text-slate-700">{item.body}</p>
              </div>
              <div className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-[#0F42C0]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Informasi Aktif</span>
              </div>
            </article>
          ))}
          {!loading && (overview?.announcements ?? []).length === 0 ? (
            <p className="col-span-full py-6 text-center text-sm text-slate-600">
              Belum ada pengumuman resmi saat ini.
            </p>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
