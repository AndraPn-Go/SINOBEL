import { Building2, Download, FolderOpen } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AgencySummaryItem, DisposisiStatus, StatusAlur } from '@shared/types';
import { Alert, Badge, Button, Card } from '@/components/ui/Primitives';
import { ApiError, apiFetchWithMeta } from '@/lib/api';
import { parseValidTahunAnggaran } from '@/lib/format';

export interface AgencySummaryFilterParams {
  q?: string;
  status_alur?: StatusAlur | '';
  disposisi_status?: DisposisiStatus | '';
  kategori_id?: string;
  negara_mitra_id?: string;
  tahun_anggaran?: string;
}

export interface AgencyGroupedViewProps {
  filters: AgencySummaryFilterParams;
  refreshTick: number;
  exportingAgency: string | null;
  onSelectAgency: (instansi: string) => void;
  onExportAgencyCsv: (instansi: string) => void;
}

export function AgencyGroupedView({
  filters,
  refreshTick,
  exportingAgency,
  onSelectAgency,
  onExportAgencyCsv,
}: AgencyGroupedViewProps) {
  const [items, setItems] = useState<AgencySummaryItem[]>([]);
  const [queryTimeMs, setQueryTimeMs] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const {
    q = '',
    status_alur = '',
    disposisi_status = '',
    kategori_id = '',
    negara_mitra_id = '',
    tahun_anggaran = '',
  } = filters;

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (status_alur) params.set('status_alur', status_alur);
      if (disposisi_status) params.set('disposisi_status', disposisi_status);
      if (kategori_id) params.set('kategori_id', kategori_id);
      if (negara_mitra_id) params.set('negara_mitra_id', negara_mitra_id);
      const validYear = parseValidTahunAnggaran(tahun_anggaran);
      if (validYear) params.set('tahun_anggaran', validYear);

      const qs = params.toString();
      const url = qs
        ? `/api/nominasi/agencies-summary?${qs}`
        : '/api/nominasi/agencies-summary';
      const res = await apiFetchWithMeta<{ items: AgencySummaryItem[] }>(url);
      setItems(res.data.items);
      setQueryTimeMs(res.queryTimeMs);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memuat rekapitulasi nominasi per instansi.');
      }
    } finally {
      setLoading(false);
    }
  }, [q, status_alur, disposisi_status, kategori_id, negara_mitra_id, tahun_anggaran, refreshTick]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  if (errorMessage) {
    return (
      <Alert variant="error" title="Gagal Memuat Rekapitulasi Instansi" onRetry={() => void loadSummary()}>
        {errorMessage}
      </Alert>
    );
  }

  if (loading) {
    return (
      <Card className="p-8 text-center text-sm text-slate-700">
        Menghitung rekapitulasi nominasi per instansi pengusul (MOV-1)...
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card className="p-8 text-center text-sm text-slate-700">
        <p className="font-medium text-slate-900">
          Belum ada instansi pengusul dengan berkas yang sesuai filter.
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Sesuaikan filter pencarian atau tambahkan nominasi baru terlebih dahulu.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <span>Total {items.length} instansi pengusul aktif terdata (MOV-1).</span>
        {queryTimeMs !== null ? <Badge tone="neutral">Kueri DB: {queryTimeMs} ms</Badge> : null}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {items.map((agency) => (
          <Card key={agency.instansi_pengusul} className="flex flex-col justify-between gap-4 p-5">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-heading text-base font-bold text-slate-900">
                      {agency.instansi_pengusul}
                    </h3>
                    <p className="text-xs text-slate-600">Rekapitulasi berkas aktif</p>
                  </div>
                </div>
                <Badge tone="navy" className="shrink-0">
                  {agency.total} Total
                </Badge>
              </div>

              <dl className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div>
                  <dt className="text-slate-600">Terdaftar</dt>
                  <dd className="font-mono font-semibold text-slate-900">{agency.terdaftar}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Perlu Revisi</dt>
                  <dd className="font-mono font-semibold text-amber-800">{agency.perlu_revisi}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Terverifikasi</dt>
                  <dd className="font-mono font-semibold text-[#0F42C0]">{agency.terverifikasi}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Disposisi</dt>
                  <dd className="font-mono font-semibold text-blue-900">{agency.disposisi}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Disahkan</dt>
                  <dd className="font-mono font-semibold text-emerald-900">{agency.disahkan}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Ditolak</dt>
                  <dd className="font-mono font-semibold text-red-900">{agency.ditolak}</dd>
                </div>
              </dl>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
              <Button
                variant="outline"
                size="sm"
                loading={exportingAgency === agency.instansi_pengusul}
                onClick={() => onExportAgencyCsv(agency.instansi_pengusul)}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ekspor CSV</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => onSelectAgency(agency.instansi_pengusul)}
              >
                <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Lihat Berkas</span>
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
