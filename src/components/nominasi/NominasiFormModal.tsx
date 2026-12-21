import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MAX_PDF_BYTES, STANDARD_AGENCIES } from '@shared/constants';
import { getScholarshipFormConfig } from '@shared/scholarshipForms';
import type {
  KategoriDTO,
  NegaraMitraDTO,
  NominasiDTO,
  StatusAlur,
} from '@shared/types';
import {
  Alert,
  Button,
  Input,
  ModalDialog,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { ApiError, apiFetch } from '@/lib/api';
import { formatBytes } from '@/lib/format';

interface SoftDuplicateMatch {
  id: string;
  nomor_surat: string;
  nama_peserta: string;
  nip_peserta_masked: string;
  instansi_pengusul: string;
  tahun_anggaran: number;
  status_alur: StatusAlur;
  kategori_nama: string;
}

interface CheckDuplicateResponse {
  has_soft_duplicate: boolean;
  hard_conflict: {
    code: string;
    message: string;
    existing_id: string;
    nomor_surat: string;
  } | null;
  matches: SoftDuplicateMatch[];
}

export interface NominasiFormModalProps {
  open: boolean;
  nominasiId: string | null;
  onClose: () => void;
  onSuccess: (saved: NominasiDTO) => void;
}

const CUSTOM_AGENCY_VALUE = '__CUSTOM__';

export function NominasiFormModal({
  open,
  nominasiId,
  onClose,
  onSuccess,
}: NominasiFormModalProps) {
  const isEdit = Boolean(nominasiId);

  const [kategoriOptions, setKategoriOptions] = useState<KategoriDTO[]>([]);
  const [negaraOptions, setNegaraOptions] = useState<NegaraMitraDTO[]>([]);
  const [loadingInit, setLoadingInit] = useState<boolean>(false);
  const [initError, setInitError] = useState<string | null>(null);

  const [nomorSurat, setNomorSurat] = useState('');
  const [tanggalSurat, setTanggalSurat] = useState('');
  const [tahunAnggaran, setTahunAnggaran] = useState('2026');
  const [perihal, setPerihal] = useState('');
  const [agencySelect, setAgencySelect] = useState<string>(STANDARD_AGENCIES[0]);
  const [customInstansi, setCustomInstansi] = useState('');
  const [namaPeserta, setNamaPeserta] = useState('');
  const [nipPeserta, setNipPeserta] = useState('');
  const [jabatanPeserta, setJabatanPeserta] = useState('');
  const [kategoriId, setKategoriId] = useState('');
  const [negaraMitraId, setNegaraMitraId] = useState('');
  const [dataTambahan, setDataTambahan] = useState<Record<string, string>>({});
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [existingPdfInfo, setExistingPdfInfo] = useState<{
    name: string;
    size: number;
    version: number;
    status: StatusAlur;
  } | null>(null);
  const [rowVersion, setRowVersion] = useState<number>(1);
  const [versionConflict, setVersionConflict] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [softMatches, setSoftMatches] = useState<SoftDuplicateMatch[]>([]);
  const [confirmSoftDuplicate, setConfirmSoftDuplicate] = useState<boolean>(false);

  const resetFormState = useCallback(() => {
    setNomorSurat('');
    setTanggalSurat('');
    setTahunAnggaran(String(new Date().getFullYear()));
    setPerihal('');
    setAgencySelect(STANDARD_AGENCIES[0]);
    setCustomInstansi('');
    setNamaPeserta('');
    setNipPeserta('');
    setJabatanPeserta('');
    setKategoriId('');
    setNegaraMitraId('');
    setDataTambahan({});
    setPdfFile(null);
    setExistingPdfInfo(null);
    setRowVersion(1);
    setVersionConflict(false);
    setErrorMessage(null);
    setSoftMatches([]);
    setConfirmSoftDuplicate(false);
  }, []);

  const loadFormDependencies = useCallback(async () => {
    if (!open) {
      return;
    }

    setLoadingInit(true);
    setInitError(null);
    setErrorMessage(null);
    setVersionConflict(false);
    setSoftMatches([]);
    setConfirmSoftDuplicate(false);

    try {
      const [katRes, negRes, detail] = await Promise.all([
        apiFetch<{ items: KategoriDTO[] }>('/api/kategori?activeOnly=true'),
        apiFetch<{ items: NegaraMitraDTO[] }>('/api/negara-mitra?activeOnly=true'),
        nominasiId ? apiFetch<NominasiDTO>(`/api/nominasi/${nominasiId}`) : Promise.resolve(null),
      ]);

      let nextKategori = katRes.items;
      let nextNegara = negRes.items;

      if (detail) {
        if (!nextKategori.some((k) => k.id === detail.kategori_id)) {
          nextKategori = [
            ...nextKategori,
            {
              id: detail.kategori_id,
              kode_kategori: detail.kategori_kode ?? 'ARSIP',
              nama_program: detail.kategori_nama ?? 'Kategori Tersimpan',
              jenis_dokumen: detail.kategori_jenis ?? 'Beasiswa Magister Bilateral',
              kuota_tahunan: 0,
              deskripsi: '',
              is_active: false,
              created_at: detail.created_at,
              updated_at: detail.updated_at,
            },
          ];
        }
        if (!nextNegara.some((n) => n.id === detail.negara_mitra_id)) {
          nextNegara = [
            ...nextNegara,
            {
              id: detail.negara_mitra_id,
              kode_negara: detail.negara_kode ?? 'MITRA',
              nama_negara: detail.negara_nama ?? 'Negara Tersimpan',
              lembaga_donor: detail.lembaga_donor ?? '-',
              skema_kemitraan: 'BILATERAL',
              kawasan_geografis: '-',
              fokus_sektor: '-',
              is_active: false,
              created_at: detail.created_at,
              updated_at: detail.updated_at,
            },
          ];
        }

        setNomorSurat(detail.nomor_surat);
        setTanggalSurat(detail.tanggal_surat);
        setTahunAnggaran(String(detail.tahun_anggaran));
        setPerihal(detail.perihal);
        if (STANDARD_AGENCIES.includes(detail.instansi_pengusul as (typeof STANDARD_AGENCIES)[number])) {
          setAgencySelect(detail.instansi_pengusul);
          setCustomInstansi('');
        } else {
          setAgencySelect(CUSTOM_AGENCY_VALUE);
          setCustomInstansi(detail.instansi_pengusul);
        }
        setNamaPeserta(detail.nama_peserta);
        setNipPeserta(detail.nip_peserta ?? '');
        setJabatanPeserta(detail.jabatan_peserta);
        setKategoriId(detail.kategori_id);
        setNegaraMitraId(detail.negara_mitra_id);
        setDataTambahan(detail.data_tambahan_json ?? {});
        setPdfFile(null);
        setExistingPdfInfo({
          name: detail.pdf_original_name,
          size: detail.pdf_size_bytes,
          version: detail.pdf_version,
          status: detail.status_alur,
        });
        setRowVersion(detail.row_version);
      } else {
        resetFormState();
      }

      setKategoriOptions(nextKategori);
      setNegaraOptions(nextNegara);
    } catch (err) {
      if (err instanceof ApiError) {
        setInitError(err.message);
      } else {
        setInitError('Gagal memuat formulir nominasi dan referensi master.');
      }
    } finally {
      setLoadingInit(false);
    }
  }, [open, nominasiId, resetFormState]);

  useEffect(() => {
    if (open) {
      void loadFormDependencies();
    } else {
      resetFormState();
    }
  }, [open, loadFormDependencies, resetFormState]);

  useEffect(() => {
    setConfirmSoftDuplicate(false);
    setSoftMatches([]);
  }, [namaPeserta, agencySelect, customInstansi, tahunAnggaran]);

  const effectiveInstansi =
    agencySelect === CUSTOM_AGENCY_VALUE ? customInstansi.trim() : agencySelect.trim();

  const selectedKategori = kategoriOptions.find((k) => k.id === kategoriId);
  const dynamicFormConfig = selectedKategori
    ? getScholarshipFormConfig(selectedKategori.jenis_dokumen)
    : null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setVersionConflict(false);

    const trimmedNomor = nomorSurat.trim();
    const trimmedPerihal = perihal.trim();
    const trimmedNama = namaPeserta.trim();
    const trimmedNip = nipPeserta.trim();
    const trimmedJabatan = jabatanPeserta.trim();
    const parsedYear = Number.parseInt(tahunAnggaran, 10);

    if (
      !trimmedNomor ||
      !tanggalSurat ||
      !Number.isFinite(parsedYear) ||
      !trimmedPerihal ||
      !effectiveInstansi ||
      !trimmedNama ||
      !trimmedJabatan ||
      !kategoriId ||
      !negaraMitraId
    ) {
      setErrorMessage('Seluruh kolom metadata wajib diisi sebelum menyimpan.');
      return;
    }

    if (!/^[0-9]{18}$/.test(trimmedNip)) {
      setErrorMessage('NIP peserta harus terdiri dari tepat 18 digit angka.');
      return;
    }

    if (!isEdit && !pdfFile) {
      setErrorMessage('Berkas PDF nominasi wajib dilampirkan (maksimal 10 MB).');
      return;
    }

    if (pdfFile && pdfFile.size > MAX_PDF_BYTES) {
      setErrorMessage('Ukuran berkas PDF melebihi batas maksimal 10 MB (10.485.760 byte).');
      return;
    }

    setSubmitting(true);

    try {
      const dupCheck = await apiFetch<CheckDuplicateResponse>('/api/nominasi/check-duplicate', {
        method: 'POST',
        body: JSON.stringify({
          nomor_surat: trimmedNomor,
          nip_peserta: trimmedNip,
          kategori_id: kategoriId,
          tahun_anggaran: parsedYear,
          nama_peserta: trimmedNama,
          instansi_pengusul: effectiveInstansi,
          exclude_id: nominasiId ?? undefined,
        }),
      });

      if (dupCheck.hard_conflict) {
        setErrorMessage(
          `${dupCheck.hard_conflict.code}: ${dupCheck.hard_conflict.message} (Surat terdaftar: ${dupCheck.hard_conflict.nomor_surat})`,
        );
        return;
      }

      if (dupCheck.has_soft_duplicate && dupCheck.matches.length > 0 && !confirmSoftDuplicate) {
        setSoftMatches(dupCheck.matches);
        return;
      }

      const formData = new FormData();
      formData.append('nomor_surat', trimmedNomor);
      formData.append('tanggal_surat', tanggalSurat);
      formData.append('tahun_anggaran', String(parsedYear));
      formData.append('perihal', trimmedPerihal);
      formData.append('instansi_pengusul', effectiveInstansi);
      formData.append('nama_peserta', trimmedNama);
      formData.append('nip_peserta', trimmedNip);
      formData.append('jabatan_peserta', trimmedJabatan);
      formData.append('kategori_id', kategoriId);
      formData.append('negara_mitra_id', negaraMitraId);
      if (dynamicFormConfig) {
        const filteredExtra: Record<string, string> = {};
        for (const field of dynamicFormConfig.fields) {
          const val = (dataTambahan[field.key] ?? '').trim();
          if (val) filteredExtra[field.key] = val;
        }
        formData.append('data_tambahan_json', JSON.stringify(filteredExtra));
      }

      if (confirmSoftDuplicate) {
        formData.append('confirm_soft_duplicate', 'true');
      }
      if (isEdit) {
        formData.append('row_version', String(rowVersion));
      }
      if (pdfFile) {
        formData.append('pdf', pdfFile);
      }

      const endpoint = isEdit ? `/api/nominasi/${nominasiId}` : '/api/nominasi';
      const method = isEdit ? 'PUT' : 'POST';

      const saved = await apiFetch<NominasiDTO>(endpoint, {
        method,
        body: formData,
      });

      onSuccess(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'SOFT_DUPLICATE_WARNING') {
          const details = err.details as { matches?: SoftDuplicateMatch[] } | undefined;
          if (details?.matches && details.matches.length > 0) {
            setSoftMatches(details.matches);
            return;
          }
        }
        if (err.code === 'VERSION_CONFLICT') {
          setVersionConflict(true);
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal menyimpan data nominasi ke server.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={isEdit ? 'Sunting / Perbarui PDF Nominasi' : 'Tambah Nominasi Baru'}
      description={
        isEdit
          ? 'Perubahan dokumen PDF pada status PERLU_REVISI akan memperbarui versi PDF dan mengatur ulang checklist verifikasi.'
          : 'Pencatatan surat pengantar K/L/Pemda beserta 1 bundel PDF resmi (maksimal 10 MB) dengan pemeriksaan duplikasi MOV-3.'
      }
      maxWidthClass="max-w-3xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button
            type="submit"
            form="nominasi-form"
            loading={submitting}
            disabled={loadingInit || Boolean(initError)}
          >
            {submitting
              ? 'Memeriksa & Menyimpan...'
              : isEdit
                ? 'Simpan Perubahan Nominasi'
                : 'Simpan Nominasi'}
          </Button>
        </>
      }
    >
      {loadingInit ? (
        <div className="py-8 text-center text-sm text-slate-700">
          Memuat formulir dan daftar referensi aktif...
        </div>
      ) : initError ? (
        <Alert
          variant="error"
          title="Gagal Memuat Data Formulir"
          onRetry={() => void loadFormDependencies()}
        >
          {initError}
        </Alert>
      ) : (
        <form id="nominasi-form" onSubmit={handleSubmit} noValidate className="space-y-4">
          {errorMessage ? (
            <Alert
              variant="error"
              title="Penyimpanan Ditolak"
              onRetry={versionConflict ? () => void loadFormDependencies() : undefined}
              retryLabel="Muat Ulang Data Terbaru"
            >
              {errorMessage}
            </Alert>
          ) : null}

          {softMatches.length > 0 ? (
            <Alert
              variant="warning"
              title="Peringatan Potensi Duplikat Lunak (Nama, Instansi, Tahun Sama)"
            >
              <p>
                Ditemukan berkas aktif dengan nama peserta, instansi pengusul, dan tahun anggaran
                yang sama pada NIP berbeda:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                {softMatches.map((match) => (
                  <li key={match.id}>
                    <span className="font-mono font-semibold">{match.nomor_surat}</span> ({match.nama_peserta},{' '}
                    <span className="font-mono">{match.nip_peserta_masked}</span>, {match.kategori_nama},{' '}
                    {match.status_alur})
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex items-start gap-2 rounded-md border border-amber-300 bg-white p-2.5 text-xs font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={confirmSoftDuplicate}
                  onChange={(event) => setConfirmSoftDuplicate(event.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-400"
                />
                <span>
                  Saya mengonfirmasi peserta berbeda (confirm_soft_duplicate) dan tetap melanjutkan
                  pencatatan.
                </span>
              </label>
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                id="form-nomor-surat"
                label="Nomor Surat Pengantar"
                placeholder="Contoh: B-105/KTLN/SETNEG/2026"
                value={nomorSurat}
                onChange={(event) => setNomorSurat(event.target.value)}
                required
              />
            </div>
            <Input
              id="form-tanggal-surat"
              type="date"
              label="Tanggal Surat"
              value={tanggalSurat}
              onChange={(event) => setTanggalSurat(event.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              id="form-tahun-anggaran"
              type="number"
              min={2020}
              max={2100}
              label="Tahun Anggaran"
              value={tahunAnggaran}
              onChange={(event) => setTahunAnggaran(event.target.value)}
              required
            />
            <div className="sm:col-span-2">
              <Input
                id="form-perihal"
                label="Perihal Surat"
                placeholder="Contoh: Usulan Calon Penerima Beasiswa Magister Luar Negeri"
                value={perihal}
                onChange={(event) => setPerihal(event.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <Select
              id="form-instansi-pengusul"
              label="Instansi Pengusul (K/L/Pemda)"
              value={agencySelect}
              onChange={(event) => setAgencySelect(event.target.value)}
              required
            >
              {STANDARD_AGENCIES.map((agency) => (
                <option key={agency} value={agency}>
                  {agency}
                </option>
              ))}
              <option value={CUSTOM_AGENCY_VALUE}>Instansi Lainnya (Isi Manual)</option>
            </Select>

            {agencySelect === CUSTOM_AGENCY_VALUE ? (
              <Input
                id="form-instansi-manual"
                label="Nama Instansi Pengusul (Manual)"
                placeholder="Masukkan nama resmi K/L/Pemda"
                value={customInstansi}
                onChange={(event) => setCustomInstansi(event.target.value)}
                required
              />
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              id="form-nama-peserta"
              label="Nama Peserta ASN"
              placeholder="Nama lengkap sesuai SK"
              value={namaPeserta}
              onChange={(event) => setNamaPeserta(event.target.value)}
              required
            />
            <Input
              id="form-nip-peserta"
              label="NIP Peserta (18 Digit)"
              placeholder="18 digit angka tanpa spasi"
              value={nipPeserta}
              onChange={(event) =>
                setNipPeserta(event.target.value.replace(/[^0-9]/g, '').slice(0, 18))
              }
              maxLength={18}
              inputMode="numeric"
              hint="Disimpan terenkripsi/tersamar pada tampilan publik dan daftar umum."
              required
            />
            <Input
              id="form-jabatan-peserta"
              label="Jabatan Peserta"
              placeholder="Contoh: Analis Kebijakan Ahli Pertama"
              value={jabatanPeserta}
              onChange={(event) => setJabatanPeserta(event.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              id="form-kategori-id"
              label="Kategori Beasiswa"
              value={kategoriId}
              onChange={(event) => setKategoriId(event.target.value)}
              required
            >
              <option value="">Pilih kategori beasiswa...</option>
              {kategoriOptions.map((kat) => (
                <option key={kat.id} value={kat.id}>
                  {kat.nama_program} ({kat.jenis_dokumen})
                </option>
              ))}
            </Select>

            <Select
              id="form-negara-mitra-id"
              label="Negara Mitra & Lembaga Donor"
              value={negaraMitraId}
              onChange={(event) => setNegaraMitraId(event.target.value)}
              required
            >
              <option value="">Pilih negara mitra...</option>
              {negaraOptions.map((neg) => (
                <option key={neg.id} value={neg.id}>
                  {neg.nama_negara} ({neg.lembaga_donor})
                </option>
              ))}
            </Select>
          </div>

          {dynamicFormConfig ? (
            <div className="space-y-3 rounded-lg border border-[#5882E8]/30 bg-[#EEF3FD]/70 p-4">
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wide text-[#1F06AC]">
                  Formulir Khusus: {selectedKategori?.jenis_dokumen}
                </p>
                <p className="text-xs leading-relaxed text-slate-700">
                  {dynamicFormConfig.documentHint}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {dynamicFormConfig.fields.map((field) =>
                  field.type === 'textarea' ? (
                    <div key={field.key} className="sm:col-span-2">
                      <Textarea
                        id={`form-extra-${field.key}`}
                        label={field.label}
                        placeholder={field.placeholder}
                        rows={2}
                        value={dataTambahan[field.key] ?? ''}
                        onChange={(event) =>
                          setDataTambahan((prev) => ({
                            ...prev,
                            [field.key]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  ) : (
                    <Input
                      key={field.key}
                      id={`form-extra-${field.key}`}
                      type={field.type === 'number' ? 'number' : 'text'}
                      label={field.label}
                      placeholder={field.placeholder}
                      value={dataTambahan[field.key] ?? ''}
                      onChange={(event) =>
                        setDataTambahan((prev) => ({
                          ...prev,
                          [field.key]: event.target.value,
                        }))
                      }
                    />
                  ),
                )}
              </div>
            </div>
          ) : null}

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <label htmlFor="form-pdf-file" className="block text-sm font-medium text-slate-900">
              {isEdit ? 'Unggah PDF Pengganti (Opsional, maksimal 10 MB)' : 'Unggah PDF Nominasi (Wajib, maksimal 10 MB)'}
            </label>
            {existingPdfInfo ? (
              <p className="text-xs text-slate-700">
                Berkas saat ini: <span className="font-semibold">{existingPdfInfo.name}</span> (
                {formatBytes(existingPdfInfo.size)}, versi PDF v{existingPdfInfo.version}, status{' '}
                {existingPdfInfo.status}).
              </p>
            ) : null}
            <input
              id="form-pdf-file"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setPdfFile(file);
              }}
              className="block w-full text-sm text-slate-800 file:mr-4 file:min-h-[40px] file:cursor-pointer file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-slate-900 hover:file:bg-slate-100"
            />
            {pdfFile ? (
              <p className="text-xs font-medium text-[#0F42C0]">
                Dipilih: {pdfFile.name} ({formatBytes(pdfFile.size)})
              </p>
            ) : null}
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
