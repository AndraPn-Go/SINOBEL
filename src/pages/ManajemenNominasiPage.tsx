import { Download, Plus, RotateCcw, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DISPOSISI_STATUS, STANDARD_AGENCIES, STATUS_ALUR } from '@shared/constants';
import type {
  DisposisiStatus,
  KategoriDTO,
  NegaraMitraDTO,
  NominasiDTO,
  StatusAlur,
} from '@shared/types';
import { AgencyGroupedView } from '@/components/nominasi/AgencyGroupedView';
import { NominasiFormModal } from '@/components/nominasi/NominasiFormModal';
import {
  NominasiTableView,
  type NominasiModalTab,
} from '@/components/nominasi/NominasiTableView';
import { VerifikasiDisposisiModal } from '@/components/nominasi/VerifikasiDisposisiModal';
import {
  Alert,
  Button,
  Card,
  GlassCard,
  Input,
  ModalDialog,
  Select,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch, apiFetchWithMeta } from '@/lib/api';
import { parseValidTahunAnggaran } from '@/lib/format';

interface NominasiListResponse {
  items: NominasiDTO[];
  total: number;
  page: number;
  limit: number;
}

type ViewTab = 'list' | 'agencies';

function extractDownloadFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match?.[1] ? match[1] : fallback;
}

export function ManajemenNominasiPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabIdPrefix = useId();

  const [activeView, setActiveView] = useState<ViewTab>('list');
  const [items, setItems] = useState<NominasiDTO[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(10);
  const [queryTimeMs, setQueryTimeMs] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  // MOV-2 filters
  const [q, setQ] = useState<string>('');
  const [instansi, setInstansi] = useState<string>('');
  const [statusAlur, setStatusAlur] = useState<StatusAlur | ''>('');
  const [disposisiStatus, setDisposisiStatus] = useState<DisposisiStatus | ''>('');
  const [kategoriId, setKategoriId] = useState<string>('');
  const [negaraMitraId, setNegaraMitraId] = useState<string>('');
  const [tahunAnggaran, setTahunAnggaran] = useState<string>('');

  const [kategoriOptions, setKategoriOptions] = useState<KategoriDTO[]>([]);
  const [negaraOptions, setNegaraOptions] = useState<NegaraMitraDTO[]>([]);

  // CSV export state
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);
  const [exportingAgency, setExportingAgency] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [formTargetId, setFormTargetId] = useState<string | null>(null);
  const [detailTarget, setDetailTarget] = useState<{
    id: string;
    tab: NominasiModalTab;
  } | null>(null);

  // Admin delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<NominasiDTO | null>(null);
  const [deleteReason, setDeleteReason] = useState<string>('');
  const [deleting, setDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const openParam = searchParams.get('open');
    if (openParam) {
      setDetailTarget({ id: openParam, tab: 'preview' });
      const next = new URLSearchParams(searchParams);
      next.delete('open');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiFetch<{ items: KategoriDTO[] }>('/api/kategori'),
      apiFetch<{ items: NegaraMitraDTO[] }>('/api/negara-mitra'),
    ])
      .then(([katRes, negRes]) => {
        if (!cancelled) {
          setKategoriOptions(katRes.items);
          setNegaraOptions(negRes.items);
        }
      })
      .catch(() => {
        // Keep filter dropdowns empty if metadata lookup fails transiently
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const buildFilterParams = useCallback(
    (overrideInstansi?: string) => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      const effectiveInstansi = overrideInstansi !== undefined ? overrideInstansi : instansi;
      if (effectiveInstansi.trim()) params.set('instansi', effectiveInstansi.trim());
      if (statusAlur) params.set('status_alur', statusAlur);
      if (disposisiStatus) params.set('disposisi_status', disposisiStatus);
      if (kategoriId) params.set('kategori_id', kategoriId);
      if (negaraMitraId) params.set('negara_mitra_id', negaraMitraId);
      const validYear = parseValidTahunAnggaran(tahunAnggaran);
      if (validYear) params.set('tahun_anggaran', validYear);
      return params;
    },
    [q, instansi, statusAlur, disposisiStatus, kategoriId, negaraMitraId, tahunAnggaran],
  );

  const loadNominasiList = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const params = buildFilterParams();
      params.set('page', String(page));
      params.set('limit', String(limit));

      const res = await apiFetchWithMeta<NominasiListResponse>(
        `/api/nominasi?${params.toString()}`,
      );
      setItems(res.data.items);
      setTotal(res.data.total);
      setQueryTimeMs(res.queryTimeMs);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memuat daftar nominasi dari server.');
      }
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams, page, limit]);

  useEffect(() => {
    if (activeView === 'list') {
      void loadNominasiList();
    }
  }, [activeView, loadNominasiList, refreshTick]);

  const handleExportCsv = async (overrideInstansi?: string) => {
    setExportError(null);
    if (overrideInstansi) {
      setExportingAgency(overrideInstansi);
    } else {
      setExportingCsv(true);
    }

    try {
      const params = buildFilterParams(overrideInstansi);
      const qs = params.toString();
      const url = qs ? `/api/nominasi/export-csv?${qs}` : '/api/nominasi/export-csv';
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'include',
      });

      if (!response.ok) {
        let message = `Gagal mengekspor CSV (kode ${response.status}).`;
        try {
          const parsed = (await response.json()) as { error?: { message?: string } };
          if (parsed?.error?.message) {
            message = parsed.error.message;
          }
        } catch {
          // Keep fallback status message
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const filename = extractDownloadFilename(
        response.headers.get('content-disposition'),
        'nominasi-ktln.csv',
      );
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Gagal mengekspor berkas CSV.');
    } finally {
      setExportingCsv(false);
      setExportingAgency(null);
    }
  };

  const resetFilters = () => {
    setQ('');
    setInstansi('');
    setStatusAlur('');
    setDisposisiStatus('');
    setKategoriId('');
    setNegaraMitraId('');
    setTahunAnggaran('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    q || instansi || statusAlur || disposisiStatus || kategoriId || negaraMitraId || tahunAnggaran,
  );

  const agencyFilters = useMemo(
    () => ({
      q,
      status_alur: statusAlur,
      disposisi_status: disposisiStatus,
      kategori_id: kategoriId,
      negara_mitra_id: negaraMitraId,
      tahun_anggaran: tahunAnggaran,
    }),
    [q, statusAlur, disposisiStatus, kategoriId, negaraMitraId, tahunAnggaran],
  );

  const tahunAnggaranError =
    tahunAnggaran.trim().length >= 4 && !parseValidTahunAnggaran(tahunAnggaran)
      ? 'Tahun anggaran harus 4 digit antara 2020 dan 2100.'
      : undefined;

  const agencyFilterOptions = useMemo(() => {
    if (
      instansi &&
      !STANDARD_AGENCIES.includes(instansi as (typeof STANDARD_AGENCIES)[number])
    ) {
      return [instansi, ...STANDARD_AGENCIES];
    }
    return [...STANDARD_AGENCIES];
  }, [instansi]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      await apiFetch<NominasiDTO>(`/api/nominasi/${deleteTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({
          alasan: deleteReason.trim() || undefined,
        }),
      });
      setDeleteTarget(null);
      setDeleteReason('');
      setRefreshTick((t) => t + 1);
    } catch (err) {
      if (err instanceof ApiError) {
        setDeleteError(err.message);
      } else {
        setDeleteError('Gagal membatalkan berkas nominasi.');
      }
    } finally {
      setDeleting(false);
    }
  };

  if (!user) {
    return null;
  }

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h1 className="font-heading text-2xl font-bold text-slate-900">
              Manajemen Nominasi Beasiswa
            </h1>
            <p className="text-sm leading-relaxed text-slate-700">
              Pencarian multi-parameter (MOV-2), pemisahan rekap per instansi (MOV-1), verifikasi
              5 syarat, disposisi pimpinan, dan pengesahan Tahap 04.
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <Button
              variant="outline"
              loading={exportingCsv}
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exportingCsv ? 'Mengekspor...' : 'Ekspor CSV'}</span>
            </Button>

            {user.role === 'VERIFIKATOR' ? (
              <Button
                variant="primary"
                onClick={() => {
                  setFormTargetId(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Nominasi</span>
              </Button>
            ) : null}
          </div>
        </div>
      </GlassCard>

      {exportError ? (
        <Alert variant="error" title="Ekspor CSV Gagal">
          {exportError}
        </Alert>
      ) : null}

      <div
        role="tablist"
        aria-label="Tampilan Manajemen Nominasi"
        className="flex flex-wrap gap-2"
      >
        <button
          id={`${tabIdPrefix}-tab-list`}
          type="button"
          role="tab"
          aria-selected={activeView === 'list'}
          aria-controls={`${tabIdPrefix}-panel-list`}
          onClick={() => setActiveView('list')}
          className={`min-h-[44px] rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
            activeView === 'list'
              ? 'border-[#0F42C0] bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
          }`}
        >
          Daftar Nominasi
        </button>
        <button
          id={`${tabIdPrefix}-tab-agencies`}
          type="button"
          role="tab"
          aria-selected={activeView === 'agencies'}
          aria-controls={`${tabIdPrefix}-panel-agencies`}
          onClick={() => setActiveView('agencies')}
          className={`min-h-[44px] rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
            activeView === 'agencies'
              ? 'border-[#0F42C0] bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
          }`}
        >
          Rekapitulasi per Instansi (MOV-1)
        </button>
      </div>

      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Search className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
            <span>Pencarian & Filter Multi-Parameter (MOV-2)</span>
          </div>
          {hasActiveFilters ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Atur Ulang Filter</span>
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            id="filter-q"
            label="Kata Kunci (Surat / Nama / NIP)"
            placeholder="Cari nomor surat, peserta, perihal..."
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
          />

          <Select
            id="filter-instansi"
            label="Instansi Pengusul"
            value={instansi}
            onChange={(event) => {
              setInstansi(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Instansi</option>
            {agencyFilterOptions.map((agency) => (
              <option key={agency} value={agency}>
                {agency}
              </option>
            ))}
          </Select>

          <Select
            id="filter-status-alur"
            label="Status Alur"
            value={statusAlur}
            onChange={(event) => {
              setStatusAlur(event.target.value as StatusAlur | '');
              setPage(1);
            }}
          >
            <option value="">Semua Status Alur</option>
            {STATUS_ALUR.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </Select>

          <Select
            id="filter-disposisi-status"
            label="Status Disposisi"
            value={disposisiStatus}
            onChange={(event) => {
              setDisposisiStatus(event.target.value as DisposisiStatus | '');
              setPage(1);
            }}
          >
            <option value="">Semua Status Disposisi</option>
            {DISPOSISI_STATUS.map((ds) => (
              <option key={ds} value={ds}>
                {ds}
              </option>
            ))}
          </Select>

          <Select
            id="filter-kategori-id"
            label="Kategori Beasiswa"
            value={kategoriId}
            onChange={(event) => {
              setKategoriId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Kategori</option>
            {kategoriOptions.map((kat) => (
              <option key={kat.id} value={kat.id}>
                {kat.nama_program}
              </option>
            ))}
          </Select>

          <Select
            id="filter-negara-mitra-id"
            label="Negara Mitra"
            value={negaraMitraId}
            onChange={(event) => {
              setNegaraMitraId(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Negara Mitra</option>
            {negaraOptions.map((neg) => (
              <option key={neg.id} value={neg.id}>
                {neg.nama_negara}
              </option>
            ))}
          </Select>

          <Input
            id="filter-tahun-anggaran"
            type="number"
            min={2020}
            max={2100}
            label="Tahun Anggaran"
            placeholder="Contoh: 2026"
            value={tahunAnggaran}
            error={tahunAnggaranError}
            onChange={(event) => {
              setTahunAnggaran(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </Card>

      {activeView === 'list' ? (
        <div
          role="tabpanel"
          id={`${tabIdPrefix}-panel-list`}
          aria-labelledby={`${tabIdPrefix}-tab-list`}
        >
          <NominasiTableView
            items={items}
            total={total}
            page={page}
            limit={limit}
            loading={loading}
            error={errorMessage}
            queryTimeMs={queryTimeMs}
            userRole={user.role}
            userId={user.id}
            onRetry={() => void loadNominasiList()}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
            onOpenDetail={(item, tab = 'preview') => setDetailTarget({ id: item.id, tab })}
            onEdit={(item) => {
              setFormTargetId(item.id);
              setFormOpen(true);
            }}
            onDeleteRequest={(item) => {
              setDeleteError(null);
              setDeleteReason('');
              setDeleteTarget(item);
            }}
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          id={`${tabIdPrefix}-panel-agencies`}
          aria-labelledby={`${tabIdPrefix}-tab-agencies`}
        >
          <AgencyGroupedView
            filters={agencyFilters}
            refreshTick={refreshTick}
            exportingAgency={exportingAgency}
            onSelectAgency={(selectedAgency) => {
              setInstansi(selectedAgency);
              setPage(1);
              setActiveView('list');
            }}
            onExportAgencyCsv={(selectedAgency) => void handleExportCsv(selectedAgency)}
          />
        </div>
      )}

      <NominasiFormModal
        open={formOpen}
        nominasiId={formTargetId}
        onClose={() => {
          setFormOpen(false);
          setFormTargetId(null);
        }}
        onSuccess={() => {
          setRefreshTick((t) => t + 1);
        }}
      />

      <VerifikasiDisposisiModal
        open={Boolean(detailTarget)}
        nominasiId={detailTarget?.id ?? null}
        initialTab={detailTarget?.tab ?? 'preview'}
        user={user}
        onClose={() => setDetailTarget(null)}
        onUpdated={() => {
          setRefreshTick((t) => t + 1);
        }}
        onRequestEditRevision={(id) => {
          setDetailTarget(null);
          setFormTargetId(id);
          setFormOpen(true);
        }}
      />

      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteReason('');
            setDeleteError(null);
          }
        }}
        title="Konfirmasi Pembatalan & Hapus Lunak Nominasi"
        description={
          deleteTarget
            ? `Berkas ${deleteTarget.nomor_surat} atas nama ${deleteTarget.nama_peserta} akan diubah menjadi DIBATALKAN.`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button
              variant="outline"
              disabled={deleting}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteReason('');
                setDeleteError(null);
              }}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              {deleting ? 'Membatalkan...' : 'Ya, Batalkan Nominasi'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {deleteError ? (
            <Alert variant="error" title="Gagal Membatalkan Nominasi">
              {deleteError}
            </Alert>
          ) : null}

          <Alert variant="warning" title="Kebijakan Pembatalan Administrator">
            Penghapusan lunak hanya diperbolehkan untuk berkas yang belum berstatus DISAHKAN.
            Tindakan ini dicatat pada log audit sistem.
          </Alert>

          <Input
            id="delete-reason-input"
            label="Alasan Pembatalan (Opsional)"
            placeholder="Contoh: Surat ditarik kembali oleh instansi pengusul"
            value={deleteReason}
            onChange={(event) => setDeleteReason(event.target.value)}
            disabled={deleting}
          />
        </div>
      </ModalDialog>
    </div>
  );
}
