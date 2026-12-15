import { Activity, BarChart3, Globe2, RefreshCw, ShieldAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DashboardStatsDTO } from '@shared/types';
import { Alert, Badge, Button, Card, GlassCard } from '@/components/ui/Primitives';
import { ApiError, apiFetchWithMeta } from '@/lib/api';
import { formatDateTimeId } from '@/lib/format';

export function DashboardPage() {
  const [stats, setStats] = useState<DashboardStatsDTO | null>(null);
  const [queryTimeMs, setQueryTimeMs] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const result = await apiFetchWithMeta<DashboardStatsDTO>('/api/dashboard');
      setStats(result.data);
      setQueryTimeMs(result.queryTimeMs);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memuat statistik dashboard analitik.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const activeDispositionTotal = stats
    ? stats.by_disposisi.BARU + stats.by_disposisi.DIPROSES + stats.by_disposisi.SELESAI
    : 0;

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-bold text-slate-900">
                Dashboard Analitik & KPI MOV
              </h1>
              {queryTimeMs !== null ? (
                <Badge tone="neutral">Kueri DB: {queryTimeMs} ms</Badge>
              ) : null}
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Statistik langsung dari basis data untuk pemantauan nominasi beasiswa luar negeri ASN,
              cegah duplikasi MOV-3, progres disposisi, dan aktivitas terbaru.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void loadDashboard()}
              loading={loading}
              disabled={loading}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? 'Memuat...' : 'Muat Ulang'}</span>
            </Button>
            <Link
              to="/app/nominasi"
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F42C0] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1F06AC]"
            >
              Buka Manajemen Nominasi
            </Link>
          </div>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Dashboard"
          onRetry={() => void loadDashboard()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      {loading && !stats ? (
        <Card className="p-6 text-sm text-slate-700">
          Mengambil statistik nominasi, kategori beasiswa, negara mitra, dan log aktivitas...
        </Card>
      ) : null}

      {!loading && !errorMessage && !stats ? (
        <Card className="p-6 text-sm text-slate-700">
          Data ringkasan dashboard belum tersedia saat ini.
        </Card>
      ) : null}

      {stats ? (
        <>
          <section aria-label="Empat KPI Utama" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Total Nominasi
              </p>
              <p className="mt-2 font-heading text-3xl font-bold text-slate-900">
                {stats.kpi.total_nominasi}
              </p>
              <p className="mt-1.5 text-xs text-slate-600">
                Disahkan: {stats.kpi.disahkan} | Ditolak: {stats.kpi.ditolak}
              </p>
            </Card>

            <Card className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Terverifikasi / Disposisi
              </p>
              <p className="mt-2 font-heading text-3xl font-bold text-[#0F42C0]">
                {stats.kpi.terverifikasi + activeDispositionTotal}
              </p>
              <p className="mt-1.5 text-xs text-slate-600">
                Terverifikasi: {stats.kpi.terverifikasi} | Disposisi tercatat: {activeDispositionTotal}
              </p>
            </Card>

            <Card className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Perlu Revisi
              </p>
              <p className="mt-2 font-heading text-3xl font-bold text-amber-800">
                {stats.kpi.perlu_revisi}
              </p>
              <p className="mt-1.5 text-xs text-slate-600">
                Berkas menunggu perbaikan dokumen oleh instansi atau verifikator
              </p>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Duplikasi Dicegah (MOV-3)
                </p>
                <ShieldAlert className="h-4 w-4 text-red-800" aria-hidden="true" />
              </div>
              <p className="mt-2 font-heading text-3xl font-bold text-red-900">
                {stats.kpi.duplicate_blocked}
              </p>
              <p className="mt-1.5 text-xs text-slate-600">
                Total blokir DUPLICATE_BLOCKED tercatat di log audit
              </p>
            </Card>
          </section>

          <section aria-label="Status Disposisi Pimpinan" className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Card className="flex items-center justify-between gap-4 border-l-4 border-l-blue-700 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Disposisi Baru (BARU)
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Menunggu tindak lanjut awal PIC Verifikator
                </p>
              </div>
              <span className="font-heading text-2xl font-bold text-blue-900">
                {stats.by_disposisi.BARU}
              </span>
            </Card>

            <Card className="flex items-center justify-between gap-4 border-l-4 border-l-amber-600 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Disposisi Diproses (DIPROSES)
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Sedang dikerjakan oleh PIC yang ditunjuk
                </p>
              </div>
              <span className="font-heading text-2xl font-bold text-amber-900">
                {stats.by_disposisi.DIPROSES}
              </span>
            </Card>

            <Card className="flex items-center justify-between gap-4 border-l-4 border-l-emerald-700 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Disposisi Selesai (SELESAI)
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Belum disposisi: {stats.by_disposisi.BELUM} berkas
                </p>
              </div>
              <span className="font-heading text-2xl font-bold text-emerald-900">
                {stats.by_disposisi.SELESAI}
              </span>
            </Card>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="p-5 lg:col-span-7">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <BarChart3 className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
                <div>
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    Distribusi Nominasi pada 6 Skema Beasiswa Luar Negeri ASN
                  </h2>
                  <p className="text-xs text-slate-600">
                    Perbandingan jumlah berkas aktif terhadap kuota tahunan masing-masing skema
                  </p>
                </div>
              </div>

              {stats.by_kategori.length === 0 ? (
                <p className="py-6 text-sm text-slate-700">
                  Belum ada kategori beasiswa aktif yang tercatat.
                </p>
              ) : (
                <div className="mt-4 space-y-4">
                  {stats.by_kategori.map((item) => {
                    const ratio =
                      item.kuota_tahunan > 0
                        ? Math.min(100, Math.round((item.total / item.kuota_tahunan) * 100))
                        : 0;
                    return (
                      <div key={item.kategori_id} className="space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900">{item.nama_program}</p>
                            <p className="text-xs text-slate-600">{item.jenis_dokumen}</p>
                          </div>
                          <span className="font-mono text-xs font-semibold text-slate-800">
                            {item.total} / {item.kuota_tahunan} kuota ({ratio}%)
                          </span>
                        </div>
                        <div
                          className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200"
                          role="progressbar"
                          aria-valuenow={ratio}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${item.nama_program}: ${item.total} dari ${item.kuota_tahunan} kuota`}
                        >
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#1F06AC] via-[#0F42C0] to-[#5882E8] transition-all"
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            <Card className="p-5 lg:col-span-5">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
                <Globe2 className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
                <div>
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    5 Negara Mitra Teratas
                  </h2>
                  <p className="text-xs text-slate-600">
                    Peringkat berdasarkan jumlah pengusulan nominasi aktif
                  </p>
                </div>
              </div>

              {stats.top_negara.length === 0 ? (
                <p className="py-6 text-sm text-slate-700">
                  Belum ada pengusulan negara mitra yang tercatat.
                </p>
              ) : (
                <ol className="mt-4 divide-y divide-slate-200">
                  {stats.top_negara.map((country, idx) => (
                    <li
                      key={country.negara_mitra_id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-xs font-bold text-slate-800">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {country.nama_negara}
                          </p>
                          <p className="text-xs text-slate-600">{country.skema_kemitraan}</p>
                        </div>
                      </div>
                      <Badge tone="navy">{country.total} berkas</Badge>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <Activity className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
              <div>
                <h2 className="font-heading text-base font-bold text-slate-900">
                  Log Aktivitas Terbaru (Tersamar UU PDP)
                </h2>
                <p className="text-xs text-slate-600">
                  Catatan audit mutasi berkas, blokir duplikasi MOV-3, dan pengesahan sistem
                </p>
              </div>
            </div>

            {stats.recent_logs.length === 0 ? (
              <p className="py-6 text-sm text-slate-700">
                Belum ada riwayat aktivitas sistem yang tercatat.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200">
                {stats.recent_logs.map((log) => (
                  <li
                    key={String(log.id)}
                    className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={log.action === 'DUPLICATE_BLOCKED' ? 'danger' : 'neutral'}>
                          {log.action}
                        </Badge>
                        <span className="text-xs font-medium text-slate-700">
                          {log.actor_name ? `${log.actor_name} (${log.actor_role})` : log.actor_role}
                        </span>
                      </div>
                      <p className="text-sm text-slate-900">{log.summary}</p>
                    </div>
                    <time
                      dateTime={log.created_at}
                      className="shrink-0 text-xs font-medium text-slate-600"
                    >
                      {formatDateTimeId(log.created_at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
