import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  RefreshCw,
  Upload,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MAX_PDF_BYTES } from '@shared/constants';
import { getScholarshipFormConfig } from '@shared/scholarshipForms';
import type { DisposisiStatus, ScholarshipCategoryType, StatusAlur } from '@shared/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  GlassCard,
  StatusBadge,
} from '@/components/ui/Primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { formatBytes } from '@/lib/format';

interface StageItem {
  number?: number;
  stage?: number;
  label?: string;
  title?: string;
  state: string;
  note?: string | null;
  detail?: string | null;
}

interface PesertaSubmissionItem {
  id: string;
  nomor_surat: string;
  tanggal_surat: string;
  tahun_anggaran: number;
  perihal: string;
  instansi_pengusul: string;
  nama_peserta: string;
  nip_peserta_masked: string;
  kategori_id: string;
  kategori_nama: string;
  kategori_jenis: ScholarshipCategoryType;
  negara_mitra_id: string;
  negara_nama: string;
  pdf_original_name: string;
  pdf_version: number;
  status_alur: StatusAlur;
  disposisi_status: DisposisiStatus;
  currentStage: number;
  isTerminal: boolean;
  stages: StageItem[];
  catatan_revisi_publik: string | null;
  alasan_terminal: string | null;
  pengesahan_nomor: string | null;
  pengesahan_digest_prefix: string | null;
  pengesahan_label: string | null;
  endorsed_at: string | null;
  data_tambahan_json: Record<string, string>;
  updated_at: string;
}

function getStageBadgeClass(state: string): string {
  const s = state.toUpperCase();
  if (s === 'COMPLETED' || s === 'DONE') return 'border-emerald-300 bg-emerald-50 text-emerald-900';
  if (s === 'CURRENT' || s === 'ACTIVE') return 'border-[#0F42C0] bg-[#EEF3FD] text-[#1F06AC]';
  if (s === 'REVISION' || s === 'NEEDS_REVISION') return 'border-amber-300 bg-amber-50 text-amber-900';
  if (s === 'REJECTED' || s === 'CANCELLED' || s === 'TERMINAL') {
    return 'border-red-300 bg-red-50 text-red-900';
  }
  return 'border-slate-200 bg-slate-50 text-slate-600';
}

export function PesertaTrackingPage() {
  const [items, setItems] = useState<PesertaSubmissionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [revisionFiles, setRevisionFiles] = useState<Record<string, File | null>>({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiFetch<{ items: PesertaSubmissionItem[] }>('/api/peserta/pengajuan');
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Gagal memuat riwayat pengajuan berkas.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  const handleUploadRevision = async (item: PesertaSubmissionItem) => {
    const file = revisionFiles[item.id];
    setActionError(null);
    setActionSuccess(null);

    if (!file) {
      setActionError('Pilih berkas PDF revisi terlebih dahulu.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setActionError('Ukuran berkas PDF revisi melebihi batas maksimal 10 MB.');
      return;
    }

    setUploadingId(item.id);
    try {
      const formData = new FormData();
      formData.append('pdf', file);
      await apiFetch(`/api/peserta/pengajuan/${item.id}/revisi`, {
        method: 'PUT',
        body: formData,
      });
      setRevisionFiles((prev) => ({ ...prev, [item.id]: null }));
      setActionSuccess(
        `Berkas revisi untuk ${item.nomor_surat} berhasil dikirim dan kembali ke antrean verifikasi.`,
      );
      await loadSubmissions();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Gagal mengunggah berkas PDF revisi.',
      );
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <Badge tone="navy">
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Tracking Pemberkasan
            </Badge>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
              Pelacakan Status Pengajuan 4 Tahap
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-700">
              Pantau progres berkas Anda secara langsung dari registrasi, verifikasi 5 syarat,
              disposisi pimpinan, hingga pengesahan akhir. Jika status berubah menjadi PERLU REVISI,
              Anda dapat mengunggah ulang PDF perbaikan langsung dari halaman ini.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void loadSubmissions()}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Muat Ulang</span>
          </Button>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Tracking"
          onRetry={() => void loadSubmissions()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="error" title="Unggah Revisi Gagal">
          {actionError}
        </Alert>
      ) : null}

      {actionSuccess ? (
        <Alert variant="success" title="Revisi Berhasil Dikirim">
          {actionSuccess}
        </Alert>
      ) : null}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-600">Memuat status pengajuan...</p>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center">
          <p className="font-heading text-base font-bold text-slate-900">
            Belum Ada Pengajuan Beasiswa
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Silakan pilih salah satu kategori beasiswa pada menu Opsi Beasiswa untuk memulai
            pengajuan.
          </p>
          <Link
            to="/peserta/opsi-beasiswa"
            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#0F42C0] px-5 text-sm font-semibold text-white hover:bg-[#1F06AC]"
          >
            Buka Opsi Beasiswa
          </Link>
        </Card>
      ) : (
        <div className="space-y-6">
          {items.map((item) => {
            const cfg = getScholarshipFormConfig(item.kategori_jenis);
            const extraEntries = Object.entries(item.data_tambahan_json ?? {}).filter(
              ([, v]) => Boolean(v && v.trim()),
            );
            const selectedRevFile = revisionFiles[item.id] ?? null;

            return (
              <Card key={item.id} className="overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="info">TA {item.tahun_anggaran}</Badge>
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {item.nomor_surat}
                      </span>
                    </div>
                    <h2 className="font-heading text-lg font-bold text-slate-900">
                      {item.kategori_nama}
                    </h2>
                    <p className="text-xs text-slate-600">
                      {item.kategori_jenis} - {item.negara_nama} - Berkas v{item.pdf_version} (
                      {item.pdf_original_name})
                    </p>
                  </div>
                  <StatusBadge status={item.status_alur} />
                </div>

                <div className="space-y-5 p-5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {item.stages.map((st, idx) => {
                      const stageNum = st.number ?? st.stage ?? idx + 1;
                      const label = st.label ?? st.title ?? `Tahap 0${stageNum}`;
                      const stateUpper = st.state.toUpperCase();
                      const isDone = stateUpper === 'COMPLETED' || stateUpper === 'DONE';
                      const isRejected =
                        stateUpper === 'REJECTED' ||
                        stateUpper === 'CANCELLED' ||
                        stateUpper === 'TERMINAL';
                      const isRev =
                        stateUpper === 'REVISION' || stateUpper === 'NEEDS_REVISION';

                      return (
                        <div
                          key={`${item.id}-st-${stageNum}`}
                          className={`rounded-xl border p-3.5 ${getStageBadgeClass(st.state)}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold">
                              Tahap 0{stageNum}
                            </span>
                            {isDone ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : isRejected ? (
                              <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : isRev ? (
                              <FileWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-1.5 text-xs font-bold leading-snug">{label}</p>
                          {st.note || st.detail ? (
                            <p className="mt-1 text-[11px] leading-relaxed opacity-90">
                              {st.note || st.detail}
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {extraEntries.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="mb-2 text-xs font-bold text-slate-800">
                        Rincian Khusus Jalur {item.kategori_jenis}
                      </p>
                      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {extraEntries.map(([k, v]) => {
                          const fieldDef = cfg.fields.find((f) => f.key === k);
                          return (
                            <div key={k}>
                              <dt className="text-[11px] font-semibold text-slate-600">
                                {fieldDef?.label ?? k.replace(/_/g, ' ')}
                              </dt>
                              <dd className="text-sm text-slate-900">{v}</dd>
                            </div>
                          );
                        })}
                      </dl>
                    </div>
                  ) : null}

                  {item.status_alur === 'PERLU_REVISI' ? (
                    <Alert variant="warning" title="Tindakan Diperlukan: Unggah Berkas Revisi">
                      <div className="space-y-3">
                        <p className="text-xs leading-relaxed">
                          Catatan dari Biro KTLN:{' '}
                          <strong>{item.catatan_revisi_publik || 'Periksa kembali kelengkapan PDF.'}</strong>
                        </p>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                          <input
                            type="file"
                            accept="application/pdf,.pdf"
                            onChange={(e) =>
                              setRevisionFiles((prev) => ({
                                ...prev,
                                [item.id]: e.target.files?.[0] ?? null,
                              }))
                            }
                            className="block w-full text-xs text-slate-800 file:mr-3 file:min-h-[38px] file:cursor-pointer file:rounded-lg file:border file:border-amber-400 file:bg-white file:px-3 file:text-xs file:font-semibold file:text-slate-900 hover:file:bg-amber-50"
                          />
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={uploadingId === item.id}
                            onClick={() => void handleUploadRevision(item)}
                            className="shrink-0"
                          >
                            <Upload className="h-4 w-4" aria-hidden="true" />
                            <span>Kirim PDF Revisi</span>
                          </Button>
                        </div>
                        {selectedRevFile ? (
                          <p className="text-[11px] font-medium text-amber-950">
                            File siap diunggah: {selectedRevFile.name} (
                            {formatBytes(selectedRevFile.size)})
                          </p>
                        ) : null}
                      </div>
                    </Alert>
                  ) : null}

                  {item.status_alur === 'DITOLAK' ? (
                    <Alert variant="error" title="Pengajuan Ditolak">
                      <p className="text-xs leading-relaxed">
                        Alasan: <strong>{item.alasan_terminal || '-'}</strong>. Sesuai kebijakan
                        Biro KTLN, Anda tidak dapat mendaftar ulang ke kategori lain pada tahun
                        anggaran {item.tahun_anggaran}.
                      </p>
                    </Alert>
                  ) : null}

                  {item.status_alur === 'DISAHKAN' && item.pengesahan_nomor ? (
                    <Alert variant="success" title="Pengajuan Resmi Disahkan">
                      <div className="space-y-1 text-xs leading-relaxed">
                        <p>
                          Nomor Pengesahan:{' '}
                          <span className="font-mono font-bold">{item.pengesahan_nomor}</span>
                        </p>
                        {item.pengesahan_label ? <p>{item.pengesahan_label}</p> : null}
                      </div>
                    </Alert>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
