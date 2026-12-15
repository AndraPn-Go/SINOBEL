import { ArrowRight, ClipboardCheck, FileSpreadsheet, ShieldCheck, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLE_LABELS } from '@shared/constants';
import type { DashboardStatsDTO, NominasiDTO, RoleCode } from '@shared/types';
import { Alert, Badge, Card, GlassCard, StatusBadge } from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch } from '@/lib/api';

interface NominasiListResponse {
  items: NominasiDTO[];
  total: number;
  page: number;
  limit: number;
}

const ROLE_WORKFLOW_SUMMARY: Record<
  RoleCode,
  { heading: string; description: string; queueTitle: string; emptyQueueMessage: string }
> = {
  VERIFIKATOR: {
    heading: 'Fokus Kerja Tim Verifikator',
    description:
      'Catat nominasi baru dengan pencegahan duplikasi MOV-3, periksa kelengkapan 5 syarat berkas, dan tindak lanjuti disposisi yang ditugaskan kepada Anda.',
    queueTitle: 'Antrean Verifikasi, Revisi, dan Disposisi PIC',
    emptyQueueMessage:
      'Tidak ada berkas berstatus TERDAFTAR, PERLU_REVISI, atau disposisi aktif untuk ditindaklanjuti saat ini.',
  },
  PIMPINAN: {
    heading: 'Fokus Kerja Pimpinan Biro KTLN',
    description:
      'Tetapkan PIC analis pada berkas terverifikasi, pantau penyelesaian disposisi, dan terbitkan pengesahan Tahap 04 dengan konfirmasi kata sandi.',
    queueTitle: 'Antrean Disposisi & Pengesahan Tahap 04',
    emptyQueueMessage:
      'Belum ada berkas terverifikasi atau disposisi selesai yang menunggu keputusan Pimpinan.',
  },
  ADMIN: {
    heading: 'Fokus Kerja Administrator Sistem',
    description:
      'Kelola master 6 skema beasiswa luar negeri, direktori negara mitra, akun petugas internal, serta pembatalan berkas non-DISAHKAN sesuai mandat SPBE.',
    queueTitle: 'Daftar Nominasi Terbaru (Pengawasan Administratif)',
    emptyQueueMessage: 'Belum ada data nominasi aktif yang tercatat dalam sistem.',
  },
};

export function InternalBerandaPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStatsDTO | null>(null);
  const [queueItems, setQueueItems] = useState<NominasiDTO[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) {
      return;
    }
    setLoading(true);
    setErrorMessage(null);

    try {
      const dashboardPromise = apiFetch<DashboardStatsDTO>('/api/dashboard');

      let queuePromise: Promise<NominasiDTO[]>;
      if (user.role === 'VERIFIKATOR') {
        queuePromise = Promise.all([
          apiFetch<NominasiListResponse>('/api/nominasi?status_alur=TERDAFTAR&limit=5'),
          apiFetch<NominasiListResponse>('/api/nominasi?status_alur=PERLU_REVISI&limit=5'),
          apiFetch<NominasiListResponse>('/api/nominasi?disposisi_status=BARU&limit=5'),
          apiFetch<NominasiListResponse>('/api/nominasi?disposisi_status=DIPROSES&limit=5'),
        ]).then(([terdaftar, revisi, dispBaru, dispProses]) => {
          const picAssigned = [
            ...(dispBaru?.items ?? []),
            ...(dispProses?.items ?? []),
          ].filter((item) => item.pic_user_id === user.id);
          const merged = [
            ...(terdaftar?.items ?? []),
            ...(revisi?.items ?? []),
            ...picAssigned,
          ];
          const seen = new Set<string>();
          return merged.filter((item) => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
          });
        });
      } else if (user.role === 'PIMPINAN') {
        queuePromise = Promise.all([
          apiFetch<NominasiListResponse>('/api/nominasi?status_alur=TERVERIFIKASI&limit=5'),
          apiFetch<NominasiListResponse>(
            '/api/nominasi?status_alur=DISPOSISI_DIPROSES&disposisi_status=SELESAI&limit=10',
          ),
        ]).then(([terverifikasi, selesai]) => {
          const readyEndorse = (selesai?.items ?? []).filter(
            (item) => item.status_alur === 'DISPOSISI_DIPROSES',
          );
          const merged = [...readyEndorse, ...(terverifikasi?.items ?? [])];
          const seen = new Set<string>();
          return merged.filter((item) => {
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
          });
        });
      } else {
        queuePromise = apiFetch<NominasiListResponse>('/api/nominasi?limit=6').then(
          (res) => res?.items ?? [],
        );
      }

      const [dashboardData, queueData] = await Promise.all([dashboardPromise, queuePromise]);
      if (dashboardData && dashboardData.kpi && dashboardData.by_disposisi) {
        setStats(dashboardData);
      } else {
        setStats(null);
      }
      setQueueItems(queueData.slice(0, 8));
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memuat ringkasan tugas dan antrean nominasi.');
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  if (!user) {
    return null;
  }

  const roleMeta = ROLE_WORKFLOW_SUMMARY[user.role];

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="navy">{user.role}</Badge>
              <span className="text-xs font-medium text-slate-700">{ROLE_LABELS[user.role]}</span>
            </div>
            <h1 className="font-heading text-2xl font-bold text-slate-900">
              Selamat bertugas, {user.full_name}
            </h1>
            <p className="text-sm text-slate-700">
              {user.jabatan} (NIP: <span className="font-mono">{user.nip_petugas_masked}</span>)
            </p>
            <p className="max-w-2xl text-sm leading-relaxed text-slate-700">
              {roleMeta.description}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Link
              to="/app/nominasi"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F42C0] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1F06AC]"
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Buka Manajemen Nominasi</span>
            </Link>
            <Link
              to="/app/dashboard"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100"
            >
              <span>Lihat Dashboard KPI</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Ringkasan Ruang Kerja"
          onRetry={() => void loadWorkspaceData()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      {loading ? (
        <Card className="p-6 text-sm text-slate-700">
          Memuat ringkasan statistik dan antrean berkas sesuai peran {user.role}...
        </Card>
      ) : null}

      {!loading && stats ? (
        <section aria-label="Ringkasan beban kerja aktif" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Total Nominasi Aktif
            </p>
            <p className="mt-2 font-heading text-2xl font-bold text-slate-900">
              {stats.kpi.total_nominasi}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {stats.kpi.disahkan} disahkan, {stats.kpi.ditolak} ditolak
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Siap Disposisi Pimpinan
            </p>
            <p className="mt-2 font-heading text-2xl font-bold text-[#0F42C0]">
              {stats.kpi.terverifikasi}
            </p>
            <p className="mt-1 text-xs text-slate-600">Status TERVERIFIKASI (5 syarat lengkap)</p>
          </Card>

          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Sedang Tahap Revisi
            </p>
            <p className="mt-2 font-heading text-2xl font-bold text-amber-800">
              {stats.kpi.perlu_revisi}
            </p>
            <p className="mt-1 text-xs text-slate-600">Menunggu perbaikan instansi / verifikator</p>
          </Card>

          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Disposisi Berjalan / Selesai
            </p>
            <p className="mt-2 font-heading text-2xl font-bold text-emerald-800">
              {stats.by_disposisi.BARU + stats.by_disposisi.DIPROSES + stats.by_disposisi.SELESAI}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Baru: {stats.by_disposisi.BARU}, Diproses: {stats.by_disposisi.DIPROSES}, Selesai:{' '}
              {stats.by_disposisi.SELESAI}
            </p>
          </Card>
        </section>
      ) : null}

      {!loading && !errorMessage ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
                <h2 className="font-heading text-lg font-bold text-slate-900">
                  {roleMeta.queueTitle}
                </h2>
              </div>
              <Link
                to="/app/nominasi"
                className="text-sm font-semibold text-[#0F42C0] hover:text-[#1F06AC] hover:underline"
              >
                Lihat Semua di Manajemen Nominasi
              </Link>
            </div>

            {queueItems.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-700">
                <p>{roleMeta.emptyQueueMessage}</p>
                <div className="mt-4">
                  <Link
                    to="/app/nominasi"
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
                  >
                    Buka Daftar Lengkap Nominasi
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-slate-200">
                {queueItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-800">
                          {item.nomor_surat}
                        </span>
                        <StatusBadge status={item.status_alur} />
                        {item.disposisi_status !== 'BELUM' ? (
                          <StatusBadge status={item.disposisi_status} />
                        ) : null}
                      </div>
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {item.nama_peserta}{' '}
                        <span className="font-mono text-xs font-normal text-slate-600">
                          ({item.nip_peserta_masked})
                        </span>
                      </p>
                      <p className="truncate text-xs text-slate-600">
                        {item.instansi_pengusul} | {item.kategori_nama ?? 'Skema Beasiswa'}
                      </p>
                    </div>

                    <Link
                      to={`/app/nominasi?open=${encodeURIComponent(item.id)}`}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                    >
                      Telaah Berkas
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="space-y-4 p-5 lg:col-span-4">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <UserCheck className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-slate-900">
                Kewenangan & Tautan Cepat
              </h2>
            </div>

            <div className="space-y-2 text-sm text-slate-700">
              <p className="font-semibold text-slate-900">{roleMeta.heading}</p>
              <p className="leading-relaxed">{roleMeta.description}</p>
            </div>

            <div className="space-y-2 pt-1">
              <Link
                to="/app/nominasi"
                className="flex min-h-[44px] items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
              >
                <span>Manajemen Nominasi & PDF</span>
                <ArrowRight className="h-4 w-4 text-slate-600" aria-hidden="true" />
              </Link>
              <Link
                to="/app/dashboard"
                className="flex min-h-[44px] items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
              >
                <span>Dashboard KPI & Audit Ringkas</span>
                <ArrowRight className="h-4 w-4 text-slate-600" aria-hidden="true" />
              </Link>
              {user.role === 'ADMIN' ? (
                <Link
                  to="/app/pengguna"
                  className="flex min-h-[44px] items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
                >
                  <span>Manajemen Pengguna Internal</span>
                  <ArrowRight className="h-4 w-4 text-slate-600" aria-hidden="true" />
                </Link>
              ) : null}
              <Link
                to="/app/tentang"
                className="flex min-h-[44px] items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900 hover:bg-slate-100"
              >
                <span>Tata Kelola UU PDP & Status DB</span>
                <ArrowRight className="h-4 w-4 text-slate-600" aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                <span>Sesi Resmi Terbatas Peran</span>
              </div>
              <p className="mt-1">
                Peran Anda ditetapkan secara ketat di server dan tidak dapat dialihkan dari
                antarmuka peramban.
              </p>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
