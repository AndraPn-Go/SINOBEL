import { Download, FileCheck2, FileText, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import {
  CHECKLIST_KEYS,
  ENDORSEMENT_MODE_SIMULATION,
  ENDORSEMENT_SIMULATION_LABEL,
} from '@shared/constants';
import { getScholarshipFormConfig } from '@shared/scholarshipForms';
import type {
  AuthUserDTO,
  ChecklistSyarat,
  NominasiDTO,
  PicOptionDTO,
} from '@shared/types';
import type { NominasiModalTab } from '@/components/nominasi/NominasiTableView';
import {
  Alert,
  Badge,
  Button,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui/Primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { formatBytes, formatDateTimeId } from '@/lib/format';

export interface VerifikasiDisposisiModalProps {
  open: boolean;
  nominasiId: string | null;
  initialTab?: NominasiModalTab;
  user: AuthUserDTO;
  onClose: () => void;
  onUpdated: (updated: NominasiDTO) => void;
  onRequestEditRevision: (nominasiId: string) => void;
}

const DEFAULT_CHECKLIST: ChecklistSyarat = {
  surat_pengantar_kl: false,
  sk_nip_asn: false,
  loa_undangan_donor: false,
  sertifikat_bahasa: false,
  surat_tugas_belajar: false,
};

export function VerifikasiDisposisiModal({
  open,
  nominasiId,
  initialTab = 'preview',
  user,
  onClose,
  onUpdated,
  onRequestEditRevision,
}: VerifikasiDisposisiModalProps) {
  const tabPrefix = useId();
  const [activeTab, setActiveTab] = useState<NominasiModalTab>(initialTab);
  const [detail, setDetail] = useState<NominasiDTO | null>(null);
  const [picOptions, setPicOptions] = useState<PicOptionDTO[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState<boolean>(false);

  // Tab 2 state
  const [checklist, setChecklist] = useState<ChecklistSyarat>(DEFAULT_CHECKLIST);
  const [catatanRevisiPublik, setCatatanRevisiPublik] = useState('');
  const [catatanInternal, setCatatanInternal] = useState('');

  // Tab 3 state
  const [selectedPicId, setSelectedPicId] = useState('');
  const [instruksiDisposisi, setInstruksiDisposisi] = useState('');
  const [returnRevisionNote, setReturnRevisionNote] = useState('');
  const [alasanTerminal, setAlasanTerminal] = useState('');
  const [endorsePassword, setEndorsePassword] = useState('');

  const syncFormFromDetail = useCallback((dto: NominasiDTO) => {
    setDetail(dto);
    setChecklist({ ...DEFAULT_CHECKLIST, ...dto.checklist_syarat });
    setCatatanRevisiPublik(dto.catatan_revisi_publik ?? '');
    setCatatanInternal(dto.catatan_verifikasi_internal ?? '');
    setSelectedPicId(dto.pic_user_id ?? '');
    setInstruksiDisposisi(dto.instruksi_disposisi ?? '');
    setReturnRevisionNote('');
    setAlasanTerminal('');
    setEndorsePassword('');
  }, []);

  const loadDetail = useCallback(async () => {
    if (!open || !nominasiId) {
      return;
    }

    setLoading(true);
    setLoadError(null);
    setActionError(null);
    setActionSuccess(null);
    setVersionConflict(false);

    try {
      const detailPromise = apiFetch<NominasiDTO>(`/api/nominasi/${nominasiId}`);
      const picPromise =
        user.role === 'PIMPINAN'
          ? apiFetch<{ items: PicOptionDTO[] }>('/api/users/pic-options')
          : Promise.resolve<{ items: PicOptionDTO[] }>({ items: [] });

      const [dto, picRes] = await Promise.all([detailPromise, picPromise]);
      syncFormFromDetail(dto);
      setPicOptions(picRes.items);
    } catch (err) {
      if (err instanceof ApiError) {
        setLoadError(err.message);
      } else {
        setLoadError('Gagal memuat rincian berkas nominasi.');
      }
    } finally {
      setLoading(false);
    }
  }, [open, nominasiId, user.role, syncFormFromDetail]);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      void loadDetail();
    } else {
      setDetail(null);
      setActionError(null);
      setActionSuccess(null);
      setVersionConflict(false);
    }
  }, [open, initialTab, loadDetail]);

  const handleApiError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError) {
      if (err.code === 'VERSION_CONFLICT') {
        setVersionConflict(true);
      }
      setActionError(err.message);
    } else {
      setActionError(fallback);
    }
  };

  const canVerify =
    Boolean(detail) &&
    user.role === 'VERIFIKATOR' &&
    (detail!.status_alur === 'TERDAFTAR' ||
      detail!.status_alur === 'PERLU_REVISI' ||
      detail!.status_alur === 'TERVERIFIKASI');

  const isAlreadyVerified = detail?.status_alur === 'TERVERIFIKASI';

  const allChecklistChecked = CHECKLIST_KEYS.every((key) => Boolean(checklist[key]));

  const handleVerifyAction = async (targetStatus: 'TERVERIFIKASI' | 'PERLU_REVISI') => {
    if (!detail || !canVerify) return;
    if (targetStatus === 'TERVERIFIKASI' && isAlreadyVerified) return;
    setActionError(null);
    setActionSuccess(null);
    setVersionConflict(false);

    if (targetStatus === 'PERLU_REVISI' && !catatanRevisiPublik.trim()) {
      setActionError('Catatan revisi publik wajib diisi saat mengembalikan berkas untuk revisi.');
      return;
    }

    if (targetStatus === 'TERVERIFIKASI' && !allChecklistChecked) {
      setActionError('Seluruh 5 butir checklist syarat administrasi wajib dicentang.');
      return;
    }

    setActionLoading(true);
    try {
      const updated = await apiFetch<NominasiDTO>(`/api/nominasi/${detail.id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({
          row_version: detail.row_version,
          target_status: targetStatus,
          checklist_syarat: checklist,
          catatan_revisi_publik:
            targetStatus === 'PERLU_REVISI' ? catatanRevisiPublik.trim() : null,
          catatan_verifikasi_internal: catatanInternal.trim() || null,
        }),
      });
      syncFormFromDetail(updated);
      setActionSuccess(
        targetStatus === 'TERVERIFIKASI'
          ? 'Berkas berhasil dinyatakan TERVERIFIKASI.'
          : 'Berkas dikembalikan ke status PERLU_REVISI.',
      );
      onUpdated(updated);
    } catch (err) {
      handleApiError(err, 'Gagal menyimpan hasil verifikasi.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDisposeAction = async (body: Record<string, unknown>, successText: string) => {
    if (!detail) return;
    setActionError(null);
    setActionSuccess(null);
    setVersionConflict(false);
    setActionLoading(true);

    try {
      const updated = await apiFetch<NominasiDTO>(`/api/nominasi/${detail.id}/dispose`, {
        method: 'PATCH',
        body: JSON.stringify({
          row_version: detail.row_version,
          ...body,
        }),
      });
      syncFormFromDetail(updated);
      setActionSuccess(successText);
      onUpdated(updated);
    } catch (err) {
      handleApiError(err, 'Gagal memproses pembaruan disposisi.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAssignPic = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedPicId) {
      setActionError('Pilih PIC Verifikator terlebih dahulu.');
      return;
    }
    if (!instruksiDisposisi.trim()) {
      setActionError('Instruksi disposisi wajib diisi.');
      return;
    }
    await handleDisposeAction(
      {
        action: 'ASSIGN_PIC',
        pic_user_id: selectedPicId,
        instruksi_disposisi: instruksiDisposisi.trim(),
      },
      'Disposisi pimpinan dan penunjukan PIC berhasil disimpan.',
    );
  };

  const handleReturnRevisionByPimpinan = async () => {
    if (!returnRevisionNote.trim()) {
      setActionError('Catatan revisi publik wajib diisi untuk mengembalikan berkas.');
      return;
    }
    await handleDisposeAction(
      {
        action: 'RETURN_TO_REVISION',
        catatan_revisi_publik: returnRevisionNote.trim(),
      },
      'Berkas dikembalikan ke tahap PERLU_REVISI.',
    );
  };

  const handleRejectByPimpinan = async () => {
    if (!alasanTerminal.trim()) {
      setActionError('Alasan penolakan wajib diisi.');
      return;
    }
    await handleDisposeAction(
      {
        action: 'DITOLAK',
        alasan_terminal: alasanTerminal.trim(),
      },
      'Nominasi ditetapkan DITOLAK.',
    );
  };

  const handleEndorseSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!detail) return;
    setActionError(null);
    setActionSuccess(null);
    setVersionConflict(false);

    if (!endorsePassword) {
      setActionError('Kata sandi konfirmasi Pimpinan wajib diisi.');
      return;
    }

    setActionLoading(true);
    try {
      const updated = await apiFetch<NominasiDTO>(`/api/nominasi/${detail.id}/endorse`, {
        method: 'POST',
        body: JSON.stringify({
          row_version: detail.row_version,
          password: endorsePassword,
        }),
      });
      syncFormFromDetail(updated);
      setActionSuccess(
        `Pengesahan Tahap 04 diterbitkan (${updated.pengesahan_nomor ?? 'DISAHKAN'}).`,
      );
      onUpdated(updated);
    } catch (err) {
      handleApiError(err, 'Gagal menerbitkan pengesahan Tahap 04.');
    } finally {
      setActionLoading(false);
    }
  };

  const isAssignedPic =
    Boolean(detail) && user.role === 'VERIFIKATOR' && detail!.pic_user_id === user.id;

  const tabs: Array<{ id: NominasiModalTab; label: string }> = [
    { id: 'preview', label: 'Pratinjau PDF & Kendali' },
    { id: 'verify', label: 'Verifikasi 5 Syarat' },
    { id: 'dispose', label: 'Disposisi & Pengesahan Tahap 04' },
  ];

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={detail ? `Telaah Berkas: ${detail.nomor_surat}` : 'Telaah Berkas Nominasi'}
      description={
        detail
          ? `${detail.nama_peserta} (${detail.nip_peserta_masked}) | ${detail.instansi_pengusul}`
          : 'Memuat rincian berkas, dokumen PDF, verifikasi 5 syarat, dan disposisi.'
      }
      maxWidthClass="max-w-4xl"
      footer={
        <>
          {detail ? (
            <Button variant="ghost" size="sm" onClick={() => void loadDetail()} disabled={loading || actionLoading}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Muat Ulang</span>
            </Button>
          ) : null}
          <Button variant="outline" onClick={onClose}>
            Tutup
          </Button>
        </>
      }
    >
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-700">
          Memuat rincian nominasi dan dokumen PDF...
        </div>
      ) : loadError ? (
        <Alert variant="error" title="Gagal Memuat Berkas" onRetry={() => void loadDetail()}>
          {loadError}
        </Alert>
      ) : detail ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.status_alur} />
              <StatusBadge status={detail.disposisi_status} />
              <Badge tone="neutral">Versi Data v{detail.row_version}</Badge>
            </div>
            <p className="font-mono text-xs text-slate-700">
              NIP Tersamar: {detail.nip_peserta_masked}
            </p>
          </div>

          {actionError ? (
            <Alert
              variant="error"
              title="Aksi Tidak Dapat Diproses"
              onRetry={versionConflict ? () => void loadDetail() : undefined}
              retryLabel="Muat Ulang Data Terbaru"
            >
              {actionError}
            </Alert>
          ) : null}

          {actionSuccess ? (
            <Alert variant="success" title="Pembaruan Tersimpan">
              {actionSuccess}
            </Alert>
          ) : null}

          <div
            role="tablist"
            aria-label="Tahapan telaah berkas nominasi"
            className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2"
          >
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`${tabPrefix}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`${tabPrefix}-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    isSelected
                      ? 'bg-[#0F42C0] text-white'
                      : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === 'preview' ? (
            <div
              role="tabpanel"
              id={`${tabPrefix}-panel-preview`}
              aria-labelledby={`${tabPrefix}-tab-preview`}
              className="space-y-4"
            >
              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-slate-600">Nomor & Tanggal Surat</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.nomor_surat} ({detail.tanggal_surat})
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">Tahun Anggaran</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">{detail.tahun_anggaran}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">Instansi Pengusul</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.instansi_pengusul}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">Peserta & Jabatan</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.nama_peserta} ({detail.jabatan_peserta})
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">Skema Beasiswa</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.kategori_nama ?? detail.kategori_jenis}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">Negara Mitra & Donor</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.negara_nama} ({detail.lembaga_donor})
                  </dd>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-slate-600">Perihal Surat</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{detail.perihal}</dd>
                </div>
              </dl>

              {user.role === 'VERIFIKATOR' && detail.status_alur === 'PERLU_REVISI' ? (
                <Alert variant="warning" title="Berkas Memerlukan Revisi PDF / Metadata">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p>
                      {detail.catatan_revisi_publik
                        ? `Catatan revisi: ${detail.catatan_revisi_publik}`
                        : 'Silakan perbarui berkas PDF atau metadata melalui formulir sunting.'}
                    </p>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onRequestEditRevision(detail.id)}
                      className="shrink-0"
                    >
                      Perbarui PDF Revisi
                    </Button>
                  </div>
                </Alert>
              ) : null}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-700">
                    <FileText className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                    <span className="font-semibold text-slate-900">{detail.pdf_original_name}</span>
                    <span>
                      ({formatBytes(detail.pdf_size_bytes)}, versi v{detail.pdf_version})
                    </span>
                  </div>
                  <a
                    href={`/api/nominasi/${detail.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={detail.pdf_original_name}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Unduh PDF Resmi</span>
                  </a>
                </div>

                <iframe
                  src={`/api/nominasi/${detail.id}/pdf`}
                  title={`Pratinjau PDF ${detail.nomor_surat}`}
                  width="100%"
                  height="420"
                  className="h-[420px] w-full rounded-lg border border-slate-200 bg-slate-50"
                />
              </div>
            </div>
          ) : null}

          {activeTab === 'verify' ? (
            <div
              role="tabpanel"
              id={`${tabPrefix}-panel-verify`}
              aria-labelledby={`${tabPrefix}-tab-verify`}
              className="space-y-4"
            >
              {user.role === 'VERIFIKATOR' && detail.status_alur === 'PERLU_REVISI' ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <span>
                    Jika instansi pengusul mengirimkan berkas perbaikan, unggah PDF revisi sebelum
                    melanjutkan verifikasi.
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onRequestEditRevision(detail.id)}
                  >
                    Perbarui PDF Revisi
                  </Button>
                </div>
              ) : null}

              {!canVerify ? (
                <Alert variant="info" title="Mode Baca-Saja">
                  Checklist verifikasi 5 syarat hanya dapat diubah oleh Tim Verifikator pada status
                  TERDAFTAR, PERLU_REVISI, atau TERVERIFIKASI.
                </Alert>
              ) : isAlreadyVerified ? (
                <Alert variant="info" title="Status Sudah TERVERIFIKASI">
                  Berkas sudah berstatus TERVERIFIKASI. Anda dapat mengembalikan berkas ke tahap
                  revisi (PERLU_REVISI) apabila diperlukan perbaikan dokumen.
                </Alert>
              ) : null}

              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCheck2 className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Checklist 5 Syarat Administrasi ({detail.kategori_jenis ?? 'Beasiswa Luar Negeri'})
                    </h3>
                  </div>
                </div>

                {(() => {
                  const formCfg = getScholarshipFormConfig(detail.kategori_jenis);
                  const extraEntries = Object.entries(detail.data_tambahan_json ?? {}).filter(
                    ([, val]) => Boolean(val && val.trim()),
                  );
                  return (
                    <>
                      {extraEntries.length > 0 ? (
                        <div className="rounded-lg border border-[#5882E8]/30 bg-[#EEF3FD]/70 p-3">
                          <p className="mb-1.5 text-xs font-bold text-[#1F06AC]">
                            Rincian Tambahan Jalur Beasiswa
                          </p>
                          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {extraEntries.map(([k, v]) => {
                              const fieldDef = formCfg.fields.find((f) => f.key === k);
                              return (
                                <div key={k}>
                                  <dt className="text-[11px] font-semibold text-slate-600">
                                    {fieldDef?.label ?? k.replace(/_/g, ' ')}
                                  </dt>
                                  <dd className="text-xs text-slate-900">{v}</dd>
                                </div>
                              );
                            })}
                          </dl>
                        </div>
                      ) : null}

                      <div className="space-y-2">
                        {CHECKLIST_KEYS.map((key, index) => (
                          <label
                            key={key}
                            className={`flex min-h-[44px] items-center gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 ${
                              canVerify ? 'cursor-pointer hover:bg-slate-50' : 'opacity-80'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(checklist[key])}
                              disabled={!canVerify || actionLoading}
                              onChange={(event) =>
                                setChecklist((prev) => ({
                                  ...prev,
                                  [key]: event.target.checked,
                                }))
                              }
                              className="h-4 w-4 rounded border-slate-400"
                            />
                            <span>
                              {index + 1}. {formCfg.checklistLabels[key]}
                            </span>
                          </label>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Textarea
                  id="verify-catatan-publik"
                  label="Catatan Revisi Publik (Wajib untuk Perlu Revisi)"
                  placeholder="Ditampilkan kepada instansi pengusul pada pelacak publik jika dikembalikan untuk revisi..."
                  value={catatanRevisiPublik}
                  onChange={(event) => setCatatanRevisiPublik(event.target.value)}
                  disabled={!canVerify || actionLoading}
                />
                <Textarea
                  id="verify-catatan-internal"
                  label="Catatan Verifikasi Internal (Khusus Petugas)"
                  placeholder="Catatan telaah internal Biro KTLN (tidak ditampilkan ke publik)..."
                  value={catatanInternal}
                  onChange={(event) => setCatatanInternal(event.target.value)}
                  disabled={!canVerify || actionLoading}
                />
              </div>

              {canVerify ? (
                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-3">
                  <Button
                    variant="outline"
                    loading={actionLoading}
                    disabled={actionLoading}
                    onClick={() => void handleVerifyAction('PERLU_REVISI')}
                  >
                    Kembalikan ke Revisi (PERLU_REVISI)
                  </Button>
                  <Button
                    variant="primary"
                    loading={actionLoading}
                    disabled={actionLoading || !allChecklistChecked || isAlreadyVerified}
                    onClick={() => void handleVerifyAction('TERVERIFIKASI')}
                  >
                    Lolos Verifikasi (TERVERIFIKASI)
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'dispose' ? (
            <div
              role="tabpanel"
              id={`${tabPrefix}-panel-dispose`}
              aria-labelledby={`${tabPrefix}-tab-dispose`}
              className="space-y-5"
            >
              {detail.status_alur === 'DISAHKAN' ? (
                <div className="space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {ENDORSEMENT_SIMULATION_LABEL} ({detail.pengesahan_mode ?? ENDORSEMENT_MODE_SIMULATION})
                    </span>
                  </div>
                  <dl className="grid grid-cols-1 gap-2 pt-1 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-emerald-800">Nomor Pengesahan</dt>
                      <dd className="font-mono font-semibold">{detail.pengesahan_nomor}</dd>
                    </div>
                    <div>
                      <dt className="text-emerald-800">Waktu Pengesahan</dt>
                      <dd className="font-semibold">{formatDateTimeId(detail.endorsed_at)}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-emerald-800">Digest Integritas SHA-256</dt>
                      <dd className="break-all font-mono font-semibold">
                        {detail.pengesahan_digest_sha256}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}

              {detail.status_alur === 'DITOLAK' || detail.status_alur === 'DIBATALKAN' ? (
                <Alert variant="error" title={`Status Terminal: ${detail.status_alur}`}>
                  <p>{detail.alasan_terminal ?? 'Berkas telah dihentikan.'}</p>
                  {detail.terminal_from_status ? (
                    <p className="mt-1 text-xs">
                      Dihentikan dari tahap: {detail.terminal_from_status}
                    </p>
                  ) : null}
                </Alert>
              ) : null}

              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-slate-600">Status Disposisi</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.disposisi_status}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">PIC Ditunjuk</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {detail.pic_name ?? 'Belum ditetapkan'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">Waktu Disposisi</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {formatDateTimeId(detail.disposed_at)}
                  </dd>
                </div>
                {detail.instruksi_disposisi ? (
                  <div className="sm:col-span-3">
                    <dt className="text-slate-600">Instruksi Disposisi Pimpinan</dt>
                    <dd className="mt-0.5 font-medium text-slate-900">
                      {detail.instruksi_disposisi}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {isAssignedPic && detail.status_alur === 'DISPOSISI_BARU' ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
                  <span>Anda ditunjuk sebagai PIC untuk berkas ini. Mulai pemrosesan disposisi.</span>
                  <Button
                    variant="primary"
                    loading={actionLoading}
                    disabled={actionLoading}
                    onClick={() =>
                      void handleDisposeAction(
                        { action: 'START_PROCESS' },
                        'Disposisi dimulai oleh PIC (DIPROSES).',
                      )
                    }
                  >
                    Mulai Tindak Lanjut (DIPROSES)
                  </Button>
                </div>
              ) : null}

              {isAssignedPic &&
              detail.status_alur === 'DISPOSISI_DIPROSES' &&
              detail.disposisi_status === 'DIPROSES' ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
                  <span>Tandai tindak lanjut disposisi selesai agar siap disahkan Pimpinan.</span>
                  <Button
                    variant="primary"
                    loading={actionLoading}
                    disabled={actionLoading}
                    onClick={() =>
                      void handleDisposeAction(
                        { action: 'COMPLETE_DISPOSITION' },
                        'Tindak lanjut disposisi ditandai SELESAI.',
                      )
                    }
                  >
                    Selesaikan Disposisi (SELESAI)
                  </Button>
                </div>
              ) : null}

              {user.role === 'PIMPINAN' && detail.status_alur === 'TERVERIFIKASI' ? (
                <form
                  onSubmit={handleAssignPic}
                  className="space-y-4 rounded-lg border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-center gap-2">
                    <Send className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Penunjukan PIC & Disposisi Baru
                    </h3>
                  </div>

                  <Select
                    id="dispose-pic-select"
                    label="Pilih PIC Analis / Tim Verifikator"
                    value={selectedPicId}
                    onChange={(event) => setSelectedPicId(event.target.value)}
                    required
                  >
                    <option value="">Pilih PIC Verifikator...</option>
                    {picOptions.map((pic) => (
                      <option key={pic.id} value={pic.id}>
                        {pic.full_name} ({pic.jabatan})
                      </option>
                    ))}
                  </Select>

                  <Textarea
                    id="dispose-instruksi"
                    label="Instruksi Disposisi Pimpinan"
                    placeholder="Tuliskan arahan telaah dan tindak lanjut untuk PIC..."
                    value={instruksiDisposisi}
                    onChange={(event) => setInstruksiDisposisi(event.target.value)}
                    required
                  />

                  <div className="flex justify-end">
                    <Button type="submit" loading={actionLoading} disabled={actionLoading}>
                      Tetapkan PIC / Disposisi Baru
                    </Button>
                  </div>
                </form>
              ) : null}

              {user.role === 'PIMPINAN' && detail.status_alur === 'DISPOSISI_BARU' ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
                  <span className="text-slate-800">
                    Disposisi baru menunggu dimulainya proses tindak lanjut.
                  </span>
                  <Button
                    variant="primary"
                    loading={actionLoading}
                    disabled={actionLoading}
                    onClick={() =>
                      void handleDisposeAction(
                        { action: 'START_PROCESS' },
                        'Status digerakkan ke DISPOSISI_DIPROSES.',
                      )
                    }
                  >
                    Mulai Proses Disposisi (DIPROSES)
                  </Button>
                </div>
              ) : null}

              {user.role === 'PIMPINAN' &&
              detail.status_alur === 'DISPOSISI_DIPROSES' &&
              detail.disposisi_status === 'DIPROSES' ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
                  <span className="text-slate-800">
                    Selesaikan disposisi terlebih dahulu sebelum membuka panel Pengesahan Tahap 04.
                  </span>
                  <Button
                    variant="primary"
                    loading={actionLoading}
                    disabled={actionLoading}
                    onClick={() =>
                      void handleDisposeAction(
                        { action: 'COMPLETE_DISPOSITION' },
                        'Disposisi ditandai SELESAI dan siap untuk Pengesahan Tahap 04.',
                      )
                    }
                  >
                    Tandai Disposisi Selesai (SELESAI)
                  </Button>
                </div>
              ) : null}

              {user.role === 'PIMPINAN' &&
              detail.status_alur === 'DISPOSISI_DIPROSES' &&
              detail.disposisi_status === 'SELESAI' ? (
                <form
                  onSubmit={handleEndorseSubmit}
                  className="space-y-4 rounded-xl border border-amber-300 bg-amber-50 p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="gold">{ENDORSEMENT_MODE_SIMULATION}</Badge>
                      <h3 className="font-heading text-sm font-bold text-amber-950">
                        {ENDORSEMENT_SIMULATION_LABEL}
                      </h3>
                    </div>
                    <p className="text-xs leading-relaxed text-amber-900">
                      Tahap 04 menerbitkan nomor pengesahan simulasi lokal dan digest SHA-256 pada
                      log audit imutabel (bukan sertifikat elektronik BSrE-BSSN produksi). Masukkan
                      ulang kata sandi akun Pimpinan untuk mengesahkan.
                    </p>
                  </div>

                  <Input
                    id="endorse-password"
                    type="password"
                    label="Kata Sandi Konfirmasi Pimpinan"
                    placeholder="Masukkan ulang kata sandi Pimpinan"
                    value={endorsePassword}
                    onChange={(event) => setEndorsePassword(event.target.value)}
                    autoComplete="current-password"
                    required
                  />

                  <div className="flex justify-end">
                    <Button type="submit" loading={actionLoading} disabled={actionLoading}>
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Sahkan Nominasi (Tahap 04)</span>
                    </Button>
                  </div>
                </form>
              ) : null}

              {user.role === 'PIMPINAN' && detail.status_alur === 'DISPOSISI_DIPROSES' ? (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    Kembalikan ke Revisi (Oleh Pimpinan)
                  </h3>
                  <Textarea
                    id="pimpinan-return-revision"
                    label="Catatan Revisi Publik"
                    placeholder="Jelaskan perbaikan yang diperlukan sebelum pengesahan..."
                    value={returnRevisionNote}
                    onChange={(event) => setReturnRevisionNote(event.target.value)}
                    disabled={actionLoading}
                  />
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      loading={actionLoading}
                      disabled={actionLoading}
                      onClick={() => void handleReturnRevisionByPimpinan()}
                    >
                      Kembalikan ke Revisi
                    </Button>
                  </div>
                </div>
              ) : null}

              {user.role === 'PIMPINAN' &&
              (detail.status_alur === 'TERVERIFIKASI' ||
                detail.status_alur === 'DISPOSISI_BARU' ||
                detail.status_alur === 'DISPOSISI_DIPROSES') ? (
                <div className="space-y-3 rounded-lg border border-red-200 bg-red-50/40 p-4">
                  <h3 className="text-sm font-bold text-red-950">
                    Penolakan Terminal Nominasi (DITOLAK)
                  </h3>
                  <Textarea
                    id="pimpinan-reject-reason"
                    label="Alasan Penolakan Resmi"
                    placeholder="Tuliskan dasar penolakan nominasi..."
                    value={alasanTerminal}
                    onChange={(event) => setAlasanTerminal(event.target.value)}
                    disabled={actionLoading}
                  />
                  <div className="flex justify-end">
                    <Button
                      variant="danger"
                      loading={actionLoading}
                      disabled={actionLoading}
                      onClick={() => void handleRejectByPimpinan()}
                    >
                      Tolak Nominasi
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </ModalDialog>
  );
}
