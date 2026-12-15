import { BookOpen, Edit3, Lock, Plus, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { SCHOLARSHIP_CATEGORIES } from '@shared/constants';
import type { KategoriDTO, ScholarshipCategoryType } from '@shared/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  GlassCard,
  Input,
  Select,
  Textarea,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch } from '@/lib/api';

interface KategoriWithCount extends KategoriDTO {
  jumlah_arsip?: number;
}

interface KategoriFormState {
  kode_kategori: string;
  nama_program: string;
  jenis_dokumen: ScholarshipCategoryType;
  kuota_tahunan: string;
  deskripsi: string;
  is_active: boolean;
}

function createEmptyForm(): KategoriFormState {
  return {
    kode_kategori: '',
    nama_program: '',
    jenis_dokumen: SCHOLARSHIP_CATEGORIES[0],
    kuota_tahunan: '25',
    deskripsi: '',
    is_active: true,
  };
}

export function KategoriPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const activeFilterId = useId();
  const activeCheckboxId = useId();

  const [items, setItems] = useState<KategoriWithCount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeOnly, setActiveOnly] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<KategoriFormState>(createEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableSuccess, setTableSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadKategori = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const qs = activeOnly ? '?activeOnly=true' : '';
      const res = await apiFetch<{ items: KategoriWithCount[] }>(`/api/kategori${qs}`);
      setItems(res.items);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memuat daftar kategori beasiswa luar negeri.');
      }
    } finally {
      setLoading(false);
    }
  }, [activeOnly]);

  useEffect(() => {
    void loadKategori();
  }, [loadKategori]);

  const filteredItems = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    if (!keyword) {
      return items;
    }
    return items.filter((item) => {
      return (
        item.kode_kategori.toLowerCase().includes(keyword) ||
        item.nama_program.toLowerCase().includes(keyword) ||
        item.jenis_dokumen.toLowerCase().includes(keyword) ||
        item.deskripsi.toLowerCase().includes(keyword)
      );
    });
  }, [items, searchTerm]);

  const handleStartEdit = (item: KategoriWithCount) => {
    setEditingId(item.id);
    setForm({
      kode_kategori: item.kode_kategori,
      nama_program: item.nama_program,
      jenis_dokumen: item.jenis_dokumen,
      kuota_tahunan: String(item.kuota_tahunan),
      deskripsi: item.deskripsi,
      is_active: item.is_active,
    });
    setFormError(null);
    setFormSuccess(null);
    setTableError(null);
    setTableSuccess(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(createEmptyForm());
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) return;

    setFormError(null);
    setFormSuccess(null);
    setTableError(null);
    setTableSuccess(null);

    const kode = form.kode_kategori.trim();
    const nama = form.nama_program.trim();
    const deskripsi = form.deskripsi.trim();
    const kuotaNum = Number.parseInt(form.kuota_tahunan, 10);

    if (!kode) {
      setFormError('Kode kategori wajib diisi.');
      return;
    }
    if (!nama) {
      setFormError('Nama program beasiswa wajib diisi.');
      return;
    }
    if (!Number.isInteger(kuotaNum) || kuotaNum < 0) {
      setFormError('Kuota tahunan informatif harus berupa bilangan bulat minimal 0.');
      return;
    }
    if (!deskripsi) {
      setFormError('Deskripsi program wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        kode_kategori: kode,
        nama_program: nama,
        jenis_dokumen: form.jenis_dokumen,
        kuota_tahunan: kuotaNum,
        deskripsi,
        is_active: form.is_active,
      };

      if (editingId) {
        const updated = await apiFetch<KategoriWithCount>(`/api/kategori/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFormSuccess(`Kategori ${updated.kode_kategori} berhasil diperbarui.`);
      } else {
        const created = await apiFetch<KategoriWithCount>('/api/kategori', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFormSuccess(`Kategori ${created.kode_kategori} berhasil ditambahkan.`);
      }

      setEditingId(null);
      setForm(createEmptyForm());
      await loadKategori();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('Gagal menyimpan data kategori beasiswa.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: KategoriWithCount) => {
    if (!isAdmin) return;
    setTogglingId(item.id);
    setTableError(null);
    setTableSuccess(null);

    try {
      const updated = await apiFetch<KategoriWithCount>(`/api/kategori/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      if (editingId === item.id) {
        setForm((prev) => ({ ...prev, is_active: updated.is_active }));
      }
      setTableSuccess(
        `Status kategori ${updated.kode_kategori} diubah menjadi ${
          updated.is_active ? 'Aktif' : 'Nonaktif'
        }.`,
      );
      await loadKategori();
    } catch (err) {
      if (err instanceof ApiError) {
        setTableError(err.message);
      } else {
        setTableError('Gagal mengubah status aktif kategori.');
      }
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
              <h1 className="font-heading text-2xl font-bold text-slate-900">
                Master Kategori Beasiswa Luar Negeri ASN
              </h1>
              <Badge tone="navy">6 Skema Murni</Badge>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Referensi resmi skema beasiswa gelar, pelatihan teknis, fellowship, dan kepemimpinan
              global ASN Biro KTLN. Kolom kuota tahunan bersifat kapasitas informatif untuk
              pemantauan dashboard, bukan pemblokir pengajuan berkas.
            </p>
          </div>

          <Button
            variant="outline"
            onClick={() => void loadKategori()}
            loading={loading}
            disabled={loading}
            className="shrink-0"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>{loading ? 'Memuat...' : 'Muat Ulang'}</span>
          </Button>
        </div>
      </GlassCard>

      {errorMessage ? (
        <Alert
          variant="error"
          title="Gagal Memuat Master Kategori"
          onRetry={() => void loadKategori()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Card className="p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0 flex-1">
                <Input
                  label="Cari Kategori atau Program"
                  placeholder="Cari kode kategori, nama program, atau skema..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <label
                htmlFor={activeFilterId}
                className="inline-flex min-h-[44px] items-center gap-2.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900"
              >
                <input
                  id={activeFilterId}
                  type="checkbox"
                  checked={activeOnly}
                  onChange={(e) => setActiveOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-400 text-[#0F42C0]"
                />
                <span>Hanya kategori aktif</span>
              </label>
            </div>
          </Card>

          {tableError ? (
            <Alert variant="error" title="Gagal Mengubah Status Kategori">
              {tableError}
            </Alert>
          ) : null}

          {tableSuccess ? (
            <Alert variant="success" title="Status Kategori Diperbarui">
              {tableSuccess}
            </Alert>
          ) : null}

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-slate-600" aria-hidden="true" />
                <h2 className="font-heading text-base font-bold text-slate-900">
                  Daftar Skema Beasiswa ({filteredItems.length})
                </h2>
              </div>
              <span className="text-xs font-medium text-slate-600">
                Kapasitas tahunan bersifat informatif
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-sm text-slate-700">
                Memuat daftar kategori beasiswa luar negeri ASN...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-6 text-sm text-slate-700">
                Tidak ada kategori beasiswa yang sesuai dengan kriteria pencarian saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-700">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Kode & Program
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Skema Dokumen
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Kuota Tahunan (Informatif)
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Arsip
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Status
                      </th>
                      {isAdmin ? (
                        <th scope="col" className="px-4 py-3 text-right">
                          Aksi Admin
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {filteredItems.map((item) => (
                      <tr key={item.id} className="align-top hover:bg-slate-50">
                        <td className="px-4 py-3.5">
                          <p className="font-mono text-xs font-bold text-[#0F42C0]">
                            {item.kode_kategori}
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">{item.nama_program}</p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-600">
                            {item.deskripsi}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Badge tone="info">{item.jenis_dokumen}</Badge>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="font-mono font-semibold text-slate-900">
                            {item.kuota_tahunan} kursi
                          </p>
                          <p className="text-xs text-slate-600">Kapasitas informatif</p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Badge tone="neutral">{item.jumlah_arsip ?? 0} arsip</Badge>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Badge tone={item.is_active ? 'success' : 'neutral'}>
                            {item.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        {isAdmin ? (
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex flex-wrap justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleStartEdit(item)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Sunting</span>
                              </Button>
                              <Button
                                variant={item.is_active ? 'secondary' : 'primary'}
                                size="sm"
                                loading={togglingId === item.id}
                                disabled={togglingId === item.id}
                                onClick={() => void handleToggleActive(item)}
                              >
                                {item.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                              </Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <aside className="lg:col-span-4">
          {isAdmin ? (
            <Card className="p-5 lg:sticky lg:top-24">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    {editingId
                      ? `Sunting Kategori: ${form.kode_kategori || 'Terpilih'}`
                      : 'Tambah Kategori Baru'}
                  </h2>
                </div>
                {editingId ? (
                  <Button variant="ghost" size="sm" onClick={handleCancelEdit}>
                    Batal
                  </Button>
                ) : null}
              </div>

              <form onSubmit={handleSubmit} className="mt-4 space-y-4">
                {formError ? (
                  <Alert variant="error" title="Validasi / Penyimpanan Gagal">
                    {formError}
                  </Alert>
                ) : null}

                {formSuccess ? (
                  <Alert variant="success" title="Perubahan Tersimpan">
                    {formSuccess}
                  </Alert>
                ) : null}

                <Input
                  label="Kode Kategori"
                  placeholder="Contoh: KAT-MAG-BIL"
                  maxLength={30}
                  value={form.kode_kategori}
                  onChange={(e) => setForm((prev) => ({ ...prev, kode_kategori: e.target.value }))}
                  required
                />

                <Input
                  label="Nama Program Beasiswa"
                  placeholder="Nama resmi program beasiswa luar negeri"
                  maxLength={150}
                  value={form.nama_program}
                  onChange={(e) => setForm((prev) => ({ ...prev, nama_program: e.target.value }))}
                  required
                />

                <Select
                  label="Jenis Skema Beasiswa"
                  value={form.jenis_dokumen}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      jenis_dokumen: e.target.value as ScholarshipCategoryType,
                    }))
                  }
                >
                  {SCHOLARSHIP_CATEGORIES.map((jenis) => (
                    <option key={jenis} value={jenis}>
                      {jenis}
                    </option>
                  ))}
                </Select>

                <Input
                  label="Kuota Tahunan (Kapasitas Informatif)"
                  type="number"
                  min={0}
                  step={1}
                  value={form.kuota_tahunan}
                  onChange={(e) => setForm((prev) => ({ ...prev, kuota_tahunan: e.target.value }))}
                  hint="Nilai kapasitas tahunan hanya untuk acuan analitik dashboard, tidak menolak usulan otomatis."
                  required
                />

                <Textarea
                  label="Deskripsi Skema"
                  placeholder="Jelaskan cakupan program dan sasaran ASN..."
                  maxLength={1000}
                  value={form.deskripsi}
                  onChange={(e) => setForm((prev) => ({ ...prev, deskripsi: e.target.value }))}
                  required
                />

                <label
                  htmlFor={activeCheckboxId}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900"
                >
                  <input
                    id={activeCheckboxId}
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-400 text-[#0F42C0]"
                  />
                  <span>Kategori aktif pada formulir nominasi</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="submit" variant="primary" loading={submitting} className="flex-1">
                    {submitting
                      ? 'Menyimpan...'
                      : editingId
                        ? 'Simpan Perubahan'
                        : 'Simpan Kategori'}
                  </Button>
                  {editingId ? (
                    <Button type="button" variant="outline" onClick={handleCancelEdit}>
                      Batal Edit
                    </Button>
                  ) : null}
                </div>
              </form>
            </Card>
          ) : (
            <Card className="p-5 lg:sticky lg:top-24">
              <div className="flex items-start gap-3">
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#0F42C0]" aria-hidden="true" />
                <div className="space-y-2">
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    Mode Baca Saja (Non-Administrator)
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-700">
                    Penambahan, penyuntingan, dan penonaktifan master kategori beasiswa dibatasi
                    khusus untuk peran ADMIN Biro KTLN.
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Anda masuk sebagai {user?.role_name ?? user?.role ?? 'Petugas'}. Anda dapat
                    meninjau seluruh 6 skema murni beasiswa luar negeri ASN, kuota tahunan
                    informatif, dan jumlah arsip aktif di samping.
                  </p>
                </div>
              </div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
