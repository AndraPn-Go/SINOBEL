import { Edit3, GraduationCap, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import type { AlumniDTO, KategoriDTO, NegaraMitraDTO } from '@shared/types';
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

interface AlumniFormState {
  nama_lengkap: string;
  instansi: string;
  kategori_id: string;
  negara_mitra_id: string;
  kampus_lembaga: string;
  tahun_lulus: string;
  ringkasan_capaian: string;
  tampil_publik: boolean;
}

const INITIAL_FORM: AlumniFormState = {
  nama_lengkap: '',
  instansi: '',
  kategori_id: '',
  negara_mitra_id: '',
  kampus_lembaga: '',
  tahun_lulus: String(new Date().getFullYear()),
  ringkasan_capaian: '',
  tampil_publik: true,
};

export function AlumniPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const publicCheckId = useId();

  const [items, setItems] = useState<AlumniDTO[]>([]);
  const [kategoriList, setKategoriList] = useState<KategoriDTO[]>([]);
  const [negaraList, setNegaraList] = useState<NegaraMitraDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [tahunFilter, setTahunFilter] = useState('');
  const [kategoriFilter, setKategoriFilter] = useState('');
  const [negaraFilter, setNegaraFilter] = useState('');
  const [instansiFilter, setInstansiFilter] = useState('');
  const [filterYears, setFilterYears] = useState<number[]>([]);
  const [filterInstansi, setFilterInstansi] = useState<string[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AlumniFormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableSuccess, setTableSuccess] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadRefs = useCallback(async () => {
    try {
      const [katRes, negRes] = await Promise.all([
        apiFetch<{ items?: KategoriDTO[] } | KategoriDTO[]>('/api/kategori'),
        apiFetch<{ items?: NegaraMitraDTO[] } | NegaraMitraDTO[]>('/api/negara-mitra'),
      ]);
      setKategoriList(Array.isArray(katRes) ? katRes : (katRes.items ?? []));
      setNegaraList(Array.isArray(negRes) ? negRes : (negRes.items ?? []));
    } catch {
      // Non-fatal; table still displays names from joined alumni query.
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const loadAlumni = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set('q', debouncedSearch);
      if (tahunFilter) params.set('tahun_lulus', tahunFilter);
      if (kategoriFilter) params.set('kategori_id', kategoriFilter);
      if (negaraFilter) params.set('negara_mitra_id', negaraFilter);
      if (instansiFilter) params.set('instansi', instansiFilter);
      const query = params.toString();
      const data = await apiFetch<{
        items: AlumniDTO[];
        filterOptions?: { years: number[]; instansi: string[] };
      }>(`/api/alumni${query ? `?${query}` : ''}`, { signal });
      if (signal?.aborted) return;
      const rows = Array.isArray(data.items) ? data.items : [];
      setItems(rows);
      if (data.filterOptions) {
        setFilterYears(data.filterOptions.years);
        setFilterInstansi(data.filterOptions.instansi);
      } else if (!query) {
        // Fallback when server response omits filterOptions (e.g., mocked tests).
        setFilterYears(
          Array.from(new Set(rows.map((r) => r.tahun_lulus))).sort((a, b) => b - a),
        );
        setFilterInstansi(
          Array.from(new Set(rows.map((r) => r.instansi).filter(Boolean))).sort((a, b) =>
            a.localeCompare(b, 'id'),
          ),
        );
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      setErrorMessage(
        err instanceof ApiError ? err.message : 'Gagal memuat database alumni dari server.',
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [debouncedSearch, instansiFilter, kategoriFilter, negaraFilter, tahunFilter]);

  useEffect(() => {
    void loadRefs();
  }, [loadRefs]);

  useEffect(() => {
    const controller = new AbortController();
    void loadAlumni(controller.signal);
    return () => controller.abort();
  }, [loadAlumni]);

  const distinctYears = useMemo(() => {
    if (filterYears.length > 0) return filterYears;
    const years = new Set<number>();
    items.forEach((item) => years.add(item.tahun_lulus));
    return Array.from(years).sort((a, b) => b - a);
  }, [filterYears, items]);

  const distinctInstansi = useMemo(() => {
    if (filterInstansi.length > 0) return filterInstansi;
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.instansi) set.add(item.instansi);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [filterInstansi, items]);

  const resetFilters = () => {
    setSearchTerm('');
    setDebouncedSearch('');
    setTahunFilter('');
    setKategoriFilter('');
    setNegaraFilter('');
    setInstansiFilter('');
  };

  const handleStartEdit = (row: AlumniDTO) => {
    setEditingId(row.id);
    setForm({
      nama_lengkap: row.nama_lengkap,
      instansi: row.instansi,
      kategori_id: row.kategori_id ?? '',
      negara_mitra_id: row.negara_mitra_id ?? '',
      kampus_lembaga: row.kampus_lembaga,
      tahun_lulus: String(row.tahun_lulus),
      ringkasan_capaian: row.ringkasan_capaian,
      tampil_publik: row.tampil_publik,
    });
    setFormError(null);
    setFormSuccess(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(INITIAL_FORM);
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSubmitting(true);
    setFormError(null);
    setFormSuccess(null);

    try {
      const payload = {
        nama_lengkap: form.nama_lengkap.trim(),
        instansi: form.instansi.trim(),
        kategori_id: form.kategori_id || null,
        negara_mitra_id: form.negara_mitra_id || null,
        kampus_lembaga: form.kampus_lembaga.trim(),
        tahun_lulus: Number(form.tahun_lulus),
        ringkasan_capaian: form.ringkasan_capaian.trim(),
        tampil_publik: form.tampil_publik,
      };
      if (editingId) {
        await apiFetch(`/api/alumni/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFormSuccess('Data alumni berhasil diperbarui.');
      } else {
        await apiFetch('/api/alumni', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFormSuccess('Data alumni baru berhasil ditambahkan.');
      }
      setEditingId(null);
      setForm(INITIAL_FORM);
      await loadAlumni();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Gagal menyimpan data alumni.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (row: AlumniDTO) => {
    if (!isAdmin) return;
    if (!window.confirm(`Hapus data alumni "${row.nama_lengkap}" dari database?`)) {
      return;
    }
    setDeletingId(row.id);
    setTableError(null);
    setTableSuccess(null);
    try {
      await apiFetch(`/api/alumni/${row.id}`, { method: 'DELETE' });
      setTableSuccess(`Data alumni "${row.nama_lengkap}" berhasil dihapus.`);
      if (editingId === row.id) {
        handleCancelEdit();
      }
      await loadAlumni();
    } catch (err) {
      setTableError(
        err instanceof ApiError ? err.message : 'Gagal menghapus data alumni.',
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="navy">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                Database Alumni
              </Badge>
              <Badge tone="info">
                {isAdmin ? 'Kelola Penuh (ADMIN)' : 'Filter & Pemilahan (VERIFIKATOR)'}
              </Badge>
            </div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-slate-900">
              Database Alumni Penerima Beasiswa Luar Negeri
            </h1>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-700">
              Rekam jejak ASN penerima beasiswa yang telah lulus untuk pemilahan data oleh Tim
              Verifikator dan publikasi terkontrol di halaman beranda (tanpa membuka NIP pribadi).
            </p>
          </div>
          <Button
            variant="outline"
            size="md"
            onClick={() => void loadAlumni()}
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
          title="Gagal Memuat Database Alumni"
          onRetry={() => void loadAlumni()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className={isAdmin ? 'space-y-4 lg:col-span-8' : 'space-y-4 lg:col-span-12'}>
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="sm:col-span-2 lg:col-span-2">
                <Input
                  label="Cari Alumni"
                  placeholder="Nama, kampus, instansi, atau capaian..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <Select
                label="Tahun Lulus"
                value={tahunFilter}
                onChange={(e) => setTahunFilter(e.target.value)}
              >
                <option value="">Semua Tahun</option>
                {distinctYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </Select>

              <Select
                label="Kategori Beasiswa"
                value={kategoriFilter}
                onChange={(e) => setKategoriFilter(e.target.value)}
              >
                <option value="">Semua Kategori</option>
                {kategoriList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.kode_kategori}
                  </option>
                ))}
              </Select>

              <Select
                label="Negara Mitra"
                value={negaraFilter}
                onChange={(e) => setNegaraFilter(e.target.value)}
              >
                <option value="">Semua Negara</option>
                {negaraList.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.nama_negara}
                  </option>
                ))}
              </Select>
            </div>

            <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
              <div className="w-full sm:w-72">
                <Select
                  label="Filter Instansi"
                  value={instansiFilter}
                  onChange={(e) => setInstansiFilter(e.target.value)}
                >
                  <option value="">Semua Instansi</option>
                  {distinctInstansi.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </Select>
              </div>
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Atur Ulang Filter
              </Button>
            </div>
          </Card>

          {tableError ? (
            <Alert variant="error" title="Aksi Alumni Gagal">
              {tableError}
            </Alert>
          ) : null}

          {tableSuccess ? (
            <Alert variant="success" title="Database Alumni Diperbarui">
              {tableSuccess}
            </Alert>
          ) : null}

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-slate-600" aria-hidden="true" />
                <h2 className="font-heading text-base font-bold text-slate-900">
                  Daftar Alumni ({items.length})
                </h2>
              </div>
              <span className="text-xs text-slate-600">
                Data simulasi diberi label tanpa NIP asli
              </span>
            </div>

            {loading ? (
              <p className="px-5 py-10 text-center text-sm text-slate-600">
                Memuat database alumni...
              </p>
            ) : items.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-600">
                Tidak ada data alumni yang cocok dengan filter aktif.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Alumni &amp; Instansi</th>
                      <th className="px-4 py-3">Program &amp; Negara</th>
                      <th className="px-4 py-3">Kampus / Lembaga</th>
                      <th className="px-4 py-3">Lulus</th>
                      <th className="px-4 py-3">Publikasi</th>
                      {isAdmin ? <th className="px-4 py-3 text-right">Aksi</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {items.map((row) => (
                      <tr key={row.id} className="align-top hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{row.nama_lengkap}</p>
                          <p className="text-xs text-slate-600">{row.instansi}</p>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-700">
                            {row.ringkasan_capaian}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {row.kategori_nama ?? 'Program Luar Negeri'}
                          </p>
                          <p className="text-xs text-slate-600">
                            {row.negara_nama ?? 'Negara Mitra'}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-800">{row.kampus_lembaga}</td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                          {row.tahun_lulus}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={row.tampil_publik ? 'success' : 'neutral'}>
                            {row.tampil_publik ? 'Publik' : 'Internal'}
                          </Badge>
                        </td>
                        {isAdmin ? (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleStartEdit(row)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Sunting</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={deletingId === row.id}
                                onClick={() => void handleDelete(row)}
                                className="text-red-700 hover:bg-red-50 hover:text-red-800"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Hapus</span>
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

        {isAdmin ? (
          <aside className="lg:col-span-4">
            <Card className="p-5 lg:sticky lg:top-24">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    {editingId ? 'Sunting Data Alumni' : 'Tambah Data Alumni'}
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
                  label="Nama Lengkap Alumni"
                  placeholder="Contoh: Dr. Raka Pratama"
                  maxLength={150}
                  value={form.nama_lengkap}
                  onChange={(e) => setForm((p) => ({ ...p, nama_lengkap: e.target.value }))}
                  required
                />

                <Input
                  label="Asal Instansi"
                  placeholder="Kementerian / Lembaga / Pemda"
                  maxLength={180}
                  value={form.instansi}
                  onChange={(e) => setForm((p) => ({ ...p, instansi: e.target.value }))}
                  required
                />

                <Select
                  label="Kategori Beasiswa"
                  value={form.kategori_id}
                  onChange={(e) => setForm((p) => ({ ...p, kategori_id: e.target.value }))}
                >
                  <option value="">Pilih kategori (opsional)</option>
                  {kategoriList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.kode_kategori} - {k.nama_program}
                    </option>
                  ))}
                </Select>

                <Select
                  label="Negara Mitra"
                  value={form.negara_mitra_id}
                  onChange={(e) => setForm((p) => ({ ...p, negara_mitra_id: e.target.value }))}
                >
                  <option value="">Pilih negara mitra (opsional)</option>
                  {negaraList.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.nama_negara} ({n.lembaga_donor})
                    </option>
                  ))}
                </Select>

                <Input
                  label="Kampus / Lembaga Tujuan"
                  placeholder="Contoh: University of Tokyo"
                  maxLength={180}
                  value={form.kampus_lembaga}
                  onChange={(e) => setForm((p) => ({ ...p, kampus_lembaga: e.target.value }))}
                  required
                />

                <Input
                  label="Tahun Lulus"
                  type="number"
                  min={1990}
                  max={2100}
                  value={form.tahun_lulus}
                  onChange={(e) => setForm((p) => ({ ...p, tahun_lulus: e.target.value }))}
                  required
                />

                <Textarea
                  label="Ringkasan Capaian"
                  rows={3}
                  maxLength={1000}
                  placeholder="Kontribusi atau fokus studi singkat..."
                  value={form.ringkasan_capaian}
                  onChange={(e) => setForm((p) => ({ ...p, ringkasan_capaian: e.target.value }))}
                  required
                />

                <label
                  htmlFor={publicCheckId}
                  className="flex items-center gap-2.5 text-sm font-medium text-slate-800"
                >
                  <input
                    id={publicCheckId}
                    type="checkbox"
                    checked={form.tampil_publik}
                    onChange={(e) => setForm((p) => ({ ...p, tampil_publik: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-400 text-[#0F42C0]"
                  />
                  <span>Tampilkan pada halaman beranda publik</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="submit" variant="primary" loading={submitting} className="flex-1">
                    {submitting
                      ? 'Menyimpan...'
                      : editingId
                        ? 'Simpan Perubahan'
                        : 'Simpan Alumni'}
                  </Button>
                  {editingId ? (
                    <Button type="button" variant="outline" onClick={handleCancelEdit}>
                      Batal Edit
                    </Button>
                  ) : null}
                </div>
              </form>
            </Card>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
