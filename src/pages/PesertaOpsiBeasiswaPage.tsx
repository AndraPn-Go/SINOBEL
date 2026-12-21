import {
  ArrowRight,
  CheckCircle2,
  GraduationCap,
  Lock,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MAX_PDF_BYTES } from '@shared/constants';
import { getScholarshipFormConfig } from '@shared/scholarshipForms';
import type { PesertaOverviewDTO, ScholarshipCategoryType } from '@shared/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  GlassCard,
  Input,
  ModalDialog,
  Select,
  StatusBadge,
  Textarea,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch } from '@/lib/api';
import { formatBytes } from '@/lib/format';

interface CatalogCategory {
  id: string;
  kode_kategori: string;
  nama_program: string;
  jenis_dokumen: ScholarshipCategoryType;
  kuota_tahunan: number;
  deskripsi: string;
}

interface CatalogCountry {
  id: string;
  kode_negara: string;
  nama_negara: string;
  lembaga_donor: string;
  skema_kemitraan: string;
  kawasan_geografis: string;
  fokus_sektor: string;
}

interface CatalogResponse {
  categories: CatalogCategory[];
  countries: CatalogCountry[];
}

export function PesertaOpsiBeasiswaPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<PesertaOverviewDTO | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [countries, setCountries] = useState<CatalogCountry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedCat, setSelectedCat] = useState<CatalogCategory | null>(null);
  const [negaraMitraId, setNegaraMitraId] = useState('');
  const [nomorSurat, setNomorSurat] = useState('');
  const [tanggalSurat, setTanggalSurat] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [perihal, setPerihal] = useState('');
  const [instansiPengusul, setInstansiPengusul] = useState('');
  const [namaPeserta, setNamaPeserta] = useState('');
  const [nipPeserta, setNipPeserta] = useState('');
  const [dataTambahan, setDataTambahan] = useState<Record<string, string>>({});
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [ovRes, catRes] = await Promise.all([
        apiFetch<PesertaOverviewDTO>('/api/peserta/overview'),
        apiFetch<CatalogResponse>('/api/peserta/catalog'),
      ]);
      setOverview(ovRes);
      setCategories(Array.isArray(catRes.categories) ? catRes.categories : []);
      setCountries(Array.isArray(catRes.countries) ? catRes.countries : []);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Gagal memuat katalog opsi beasiswa.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeApp = overview?.active_application ?? null;
  const currentYear = overview?.tahun_anggaran ?? new Date().getFullYear();

  const openApplyModal = async (cat: CatalogCategory) => {
    setSelectedCat(cat);
    setFormError(null);
    setPdfFile(null);
    setDataTambahan({});
    setNegaraMitraId(countries[0]?.id ?? '');
    setNomorSurat('');
    setTanggalSurat(new Date().toISOString().slice(0, 10));
    setPerihal(`Pengajuan ${cat.nama_program} Tahun ${currentYear}`);
    setNamaPeserta(user?.full_name ?? '');
    setInstansiPengusul(user?.jabatan && user.jabatan !== 'Peserta' ? user.jabatan : '');
    setNipPeserta('');

    // Pre-fill from /api/peserta/profile so participant doesn't retype NIP/instansi.
    try {
      const profile = await apiFetch<{
        full_name: string;
        nip_petugas: string | null;
        jabatan: string;
      }>('/api/peserta/profile');
      if (profile.full_name) setNamaPeserta(profile.full_name);
      if (profile.nip_petugas) setNipPeserta(profile.nip_petugas);
      if (profile.jabatan && profile.jabatan !== 'Peserta') {
        setInstansiPengusul(profile.jabatan);
      }
    } catch {
      // Non-fatal: participant can type manually.
    }
  };

  const closeModal = () => {
    if (submitting) return;
    setSelectedCat(null);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCat) return;
    setFormError(null);

    if (!/^[0-9]{18}$/.test(nipPeserta.trim())) {
      setFormError('NIP peserta harus tepat 18 digit angka.');
      return;
    }
    if (!negaraMitraId) {
      setFormError('Pilih negara mitra tujuan terlebih dahulu.');
      return;
    }
    if (!pdfFile) {
      setFormError('Berkas PDF gabungan syarat wajib diunggah (maksimal 10 MB).');
      return;
    }
    if (pdfFile.size > MAX_PDF_BYTES) {
      setFormError('Ukuran berkas PDF melebihi batas maksimal 10 MB.');
      return;
    }

    const cfg = getScholarshipFormConfig(selectedCat.jenis_dokumen);
    for (const field of cfg.fields) {
      if (field.required && !(dataTambahan[field.key] ?? '').trim()) {
        setFormError(`Kolom "${field.label}" wajib diisi untuk jalur ${selectedCat.jenis_dokumen}.`);
        return;
      }
    }

    const formData = new FormData();
    formData.append('kategori_id', selectedCat.id);
    formData.append('negara_mitra_id', negaraMitraId);
    formData.append('tahun_anggaran', String(currentYear));
    formData.append('nomor_surat', nomorSurat.trim());
    formData.append('tanggal_surat', tanggalSurat);
    formData.append('perihal', perihal.trim());
    formData.append('instansi_pengusul', instansiPengusul.trim());
    formData.append('nama_peserta', namaPeserta.trim());
    formData.append('nip_peserta', nipPeserta.trim());
    formData.append('data_tambahan_json', JSON.stringify(dataTambahan));
    formData.append('pdf', pdfFile);

    setSubmitting(true);
    try {
      await apiFetch('/api/peserta/pengajuan', {
        method: 'POST',
        body: formData,
      });
      setSelectedCat(null);
      navigate('/peserta/tracking');
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Gagal mengirim pengajuan beasiswa.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const activeConfig = selectedCat
    ? getScholarshipFormConfig(selectedCat.jenis_dokumen)
    : null;

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="space-y-2">
          <Badge tone="navy">
            <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
            Opsi Beasiswa TA {currentYear}
          </Badge>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
            Pilihan Program Beasiswa Luar Negeri ASN
          </h1>
          <p className="max-w-3xl text-sm leading-relaxed text-slate-700">
            Pilih salah satu dari 6 skema murni beasiswa luar negeri. Formulir dan daftar syarat
            dokumen akan menyesuaikan secara otomatis dengan kategori jalur yang Anda pilih.
          </p>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Katalog"
          onRetry={() => void loadData()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      {activeApp ? (
        <Alert
          variant={activeApp.status_alur === 'DITOLAK' ? 'error' : 'warning'}
          title={
            activeApp.status_alur === 'DITOLAK'
              ? `Pendaftaran Tahun Anggaran ${currentYear} Terkunci (Status: DITOLAK)`
              : `Kuota 1 Kategori Tahun Anggaran ${currentYear} Telah Digunakan`
          }
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed">
              Anda sudah terdaftar pada program <strong>{activeApp.kategori_nama}</strong> ({activeApp.negara_nama}, nomor surat{' '}
              <span className="font-mono font-semibold">{activeApp.nomor_surat}</span>). Sesuai
              ketentuan Biro KTLN, setiap peserta hanya dapat mendaftar 1 kategori per tahun
              anggaran, dan status DITOLAK tidak dapat dialihkan ke kategori lain pada tahun yang
              sama.
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <StatusBadge status={activeApp.status_alur} />
              <Link
                to="/peserta/tracking"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#0F42C0] px-4 text-xs font-semibold text-white hover:bg-[#1F06AC]"
              >
                <span>Lihat Tracking</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Alert>
      ) : null}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-600">Memuat daftar opsi beasiswa...</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {categories.map((cat) => {
            const cfg = getScholarshipFormConfig(cat.jenis_dokumen);
            const isLocked = Boolean(activeApp);
            const isCurrentPick = activeApp?.kategori_id === cat.id;

            return (
              <Card
                key={cat.id}
                className={`flex flex-col justify-between p-5 ${
                  isCurrentPick ? 'border-[#0F42C0] ring-1 ring-[#0F42C0]/20' : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone={isCurrentPick ? 'navy' : 'info'}>{cat.kode_kategori}</Badge>
                    <span className="text-xs font-semibold text-slate-600">
                      Kuota: {cat.kuota_tahunan} / tahun
                    </span>
                  </div>
                  <div>
                    <h2 className="font-heading text-lg font-bold text-slate-900">
                      {cat.nama_program}
                    </h2>
                    <p className="text-xs font-medium text-[#0F42C0]">{cat.jenis_dokumen}</p>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {cat.deskripsi || cfg.description}
                  </p>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      5 Syarat Berkas Jalur Ini
                    </p>
                    <ul className="space-y-1 text-xs text-slate-700">
                      {Object.values(cfg.checklistLabels).map((label) => (
                        <li key={label} className="flex items-start gap-2">
                          <CheckCircle2
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F42C0]"
                            aria-hidden="true"
                          />
                          <span>{label}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-5">
                  {isCurrentPick ? (
                    <Link
                      to="/peserta/tracking"
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#1F06AC] px-4 text-sm font-semibold text-white hover:bg-[#0F42C0]"
                    >
                      <span>Sedang Diajukan - Lihat Tracking</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : isLocked ? (
                    <Button type="button" variant="outline" disabled className="w-full rounded-full">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                      <span>Terkunci untuk TA {currentYear}</span>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => void openApplyModal(cat)}
                      className="w-full rounded-full"
                    >
                      <span>Ajukan Jalur Ini</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ModalDialog
        open={Boolean(selectedCat)}
        onClose={closeModal}
        title={
          selectedCat
            ? `Pengajuan: ${selectedCat.nama_program}`
            : 'Formulir Pengajuan Beasiswa'
        }
        maxWidthClass="max-w-3xl"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeModal} disabled={submitting}>
              Batal
            </Button>
            <Button
              type="submit"
              form="peserta-apply-form"
              variant="primary"
              loading={submitting}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Mengirim...' : 'Kirim Pengajuan'}</span>
            </Button>
          </div>
        }
      >
        {selectedCat && activeConfig ? (
          <form id="peserta-apply-form" onSubmit={handleSubmit} className="space-y-4">
            {formError ? (
              <Alert variant="error" title="Pengajuan Belum Dapat Dikirim">
                {formError}
              </Alert>
            ) : null}

            <Alert variant="info" title={`Panduan Dokumen: ${selectedCat.jenis_dokumen}`}>
              {activeConfig.documentHint}
            </Alert>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Nama Lengkap Peserta"
                value={namaPeserta}
                onChange={(e) => setNamaPeserta(e.target.value)}
                required
              />
              <Input
                label="NIP Peserta (18 Digit)"
                value={nipPeserta}
                onChange={(e) =>
                  setNipPeserta(e.target.value.replace(/[^0-9]/g, '').slice(0, 18))
                }
                maxLength={18}
                inputMode="numeric"
                placeholder="18 digit angka tanpa spasi"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Asal Instansi (K/L/Pemda)"
                value={instansiPengusul}
                onChange={(e) => setInstansiPengusul(e.target.value)}
                placeholder="Nama instansi resmi"
                required
              />
              <Select
                label="Negara Mitra & Lembaga Donor"
                value={negaraMitraId}
                onChange={(e) => setNegaraMitraId(e.target.value)}
                required
              >
                <option value="">Pilih negara mitra...</option>
                {countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nama_negara} ({c.lembaga_donor})
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Input
                  label="Nomor Surat Pengantar"
                  placeholder="Contoh: B-201/KTLN/2026"
                  value={nomorSurat}
                  onChange={(e) => setNomorSurat(e.target.value)}
                  required
                />
              </div>
              <Input
                label="Tanggal Surat"
                type="date"
                value={tanggalSurat}
                onChange={(e) => setTanggalSurat(e.target.value)}
                required
              />
            </div>

            <Input
              label="Perihal Pengajuan"
              value={perihal}
              onChange={(e) => setPerihal(e.target.value)}
              required
            />

            <div className="space-y-3 rounded-xl border border-[#5882E8]/30 bg-[#EEF3FD]/70 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#1F06AC]">
                Isian Khusus Jalur {selectedCat.jenis_dokumen}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {activeConfig.fields.map((field) =>
                  field.type === 'textarea' ? (
                    <div key={field.key} className="sm:col-span-2">
                      <Textarea
                        label={field.label}
                        placeholder={field.placeholder}
                        rows={2}
                        value={dataTambahan[field.key] ?? ''}
                        onChange={(e) =>
                          setDataTambahan((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        required={field.required}
                      />
                    </div>
                  ) : (
                    <Input
                      key={field.key}
                      type={field.type === 'number' ? 'number' : 'text'}
                      label={field.label}
                      placeholder={field.placeholder}
                      value={dataTambahan[field.key] ?? ''}
                      onChange={(e) =>
                        setDataTambahan((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      required={field.required}
                    />
                  ),
                )}
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label
                htmlFor="peserta-apply-pdf"
                className="block text-sm font-medium text-slate-900"
              >
                Unggah 1 Berkas PDF Gabungan Syarat (Wajib, Maks. 10 MB)
              </label>
              <input
                id="peserta-apply-pdf"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                className="block w-full text-sm text-slate-800 file:mr-4 file:min-h-[40px] file:cursor-pointer file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-slate-900 hover:file:bg-slate-100"
                required
              />
              {pdfFile ? (
                <p className="text-xs font-medium text-[#0F42C0]">
                  Berkas dipilih: {pdfFile.name} ({formatBytes(pdfFile.size)})
                </p>
              ) : null}
            </div>
          </form>
        ) : null}
      </ModalDialog>
    </div>
  );
}
