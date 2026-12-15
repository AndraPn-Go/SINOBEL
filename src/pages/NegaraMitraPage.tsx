import { Edit3, Globe2, Lock, Plus, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { SKEMA_KEMITRAAN } from '@shared/constants';
import type { NegaraMitraDTO, SkemaKemitraan } from '@shared/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  GlassCard,
  Input,
  Select,
} from '@/components/ui/Primitives';
import { useAuth } from '@/context/AuthContext';
import { ApiError, apiFetch } from '@/lib/api';

interface NegaraWithCount extends NegaraMitraDTO {
  jumlah_arsip?: number;
}

interface NegaraFormState {
  kode_negara: string;
  nama_negara: string;
  lembaga_donor: string;
  skema_kemitraan: SkemaKemitraan;
  kawasan_geografis: string;
  fokus_sektor: string;
  is_active: boolean;
}

function createEmptyForm(): NegaraFormState {
  return {
    kode_negara: '',
    nama_negara: '',
    lembaga_donor: '',
    skema_kemitraan: 'BILATERAL',
    kawasan_geografis: '',
    fokus_sektor: '',
    is_active: true,
  };
}

export function NegaraMitraPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const activeFilterId = useId();
  const activeCheckboxId = useId();

  const [items, setItems] = useState<NegaraWithCount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [skemaFilter, setSkemaFilter] = useState<SkemaKemitraan | ''>('');
  const [activeOnly, setActiveOnly] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<NegaraFormState>(createEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableSuccess, setTableSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadNegaraMitra = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams();
      if (skemaFilter) {
        params.set('skema', skemaFilter);
      }
      if (activeOnly) {
        params.set('activeOnly', 'true');
      }
      const query = params.toString();
      const url = query ? `/api/negara-mitra?${query}` : '/api/negara-mitra';
      const res = await apiFetch<{ items: NegaraWithCount[] }>(url);
      setItems(res.items);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Gagal memuat daftar negara mitra dan lembaga donor.');
      }
    } finally {
      setLoading(false);
    }
  }, [skemaFilter, activeOnly]);

  useEffect(() => {
    void loadNegaraMitra();
  }, [loadNegaraMitra]);

  const filteredItems = useMemo(() => {
    const keyword = searchTerm.trim().toLowerCase();
    if (!keyword) {
      return items;
    }
    return items.filter((item) => {
      return (
        item.kode_negara.toLowerCase().includes(keyword) ||
        item.nama_negara.toLowerCase().includes(keyword) ||
        item.lembaga_donor.toLowerCase().includes(keyword) ||
        item.kawasan_geografis.toLowerCase().includes(keyword) ||
        item.fokus_sektor.toLowerCase().includes(keyword)
      );
    });
  }, [items, searchTerm]);

  const handleStartEdit = (item: NegaraWithCount) => {
    setEditingId(item.id);
    setForm({
      kode_negara: item.kode_negara,
      nama_negara: item.nama_negara,
      lembaga_donor: item.lembaga_donor,
      skema_kemitraan: item.skema_kemitraan,
      kawasan_geografis: item.kawasan_geografis,
      fokus_sektor: item.fokus_sektor,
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

    const kode = form.kode_negara.trim().toUpperCase();
    const nama = form.nama_negara.trim();
    const donor = form.lembaga_donor.trim();
    const kawasan = form.kawasan_geografis.trim();
    const sektor = form.fokus_sektor.trim();

    if (kode.length < 2 || kode.length > 10) {
      setFormError('Kode negara harus terdiri atas 2 sampai 10 karakter.');
      return;
    }
    if (!nama) {
      setFormError('Nama negara mitra wajib diisi.');
      return;
    }
    if (!donor) {
      setFormError('Nama lembaga donor wajib diisi.');
      return;
    }
    if (!kawasan) {
      setFormError('Kawasan geografis wajib diisi.');
      return;
    }
    if (!sektor) {
      setFormError('Fokus sektor wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        kode_negara: kode,
        nama_negara: nama,
        lembaga_donor: donor,
        skema_kemitraan: form.skema_kemitraan,
        kawasan_geografis: kawasan,
        fokus_sektor: sektor,
        is_active: form.is_active,
      };

      if (editingId) {
        const updated = await apiFetch<NegaraWithCount>(`/api/negara-mitra/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setFormSuccess(
          `Negara mitra ${updated.kode_negara} (${updated.nama_negara}) berhasil diperbarui.`,
        );
      } else {
        const created = await apiFetch<NegaraWithCount>('/api/negara-mitra', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFormSuccess(
          `Negara mitra ${created.kode_negara} (${created.nama_negara}) berhasil ditambahkan.`,
        );
      }

      setEditingId(null);
      setForm(createEmptyForm());
      await loadNegaraMitra();
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('Gagal menyimpan data negara mitra.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: NegaraWithCount) => {
    if (!isAdmin) return;
    setTogglingId(item.id);
    setTableError(null);
    setTableSuccess(null);

    try {
      const updated = await apiFetch<NegaraWithCount>(`/api/negara-mitra/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !item.is_active }),
      });
      if (editingId === item.id) {
        setForm((prev) => ({ ...prev, is_active: updated.is_active }));
      }
      setTableSuccess(
        `Status negara mitra ${updated.nama_negara} diubah menjadi ${
          updated.is_active ? 'Aktif' : 'Nonaktif'
        }.`,
      );
      await loadNegaraMitra();
    } catch (err) {
      if (err instanceof ApiError) {
        setTableError(err.message);
      } else {
        setTableError('Gagal mengubah status aktif negara mitra.');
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
              <Globe2 className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
              <h1 className="font-heading text-2xl font-bold text-slate-900">
                Direktori Negara Mitra & Lembaga Donor
              </h1>
              <Badge tone="navy">Bilateral & Multilateral</Badge>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Daftar negara mitra, lembaga donor resmi, skema kemitraan, kawasan geografis, dan
              fokus sektor prioritas dalam program beasiswa luar negeri ASN Biro KTLN.
            </p>
          </div>

          <Button
            variant="outline"
            onClick={() => void loadNegaraMitra()}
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
          title="Gagal Memuat Negara Mitra"
          onRetry={() => void loadNegaraMitra()}
        >
          {errorMessage}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-5">
                <Input
                  label="Cari Negara atau Lembaga Donor"
                  placeholder="Cari kode, negara, donor, kawasan..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <div className="sm:col-span-4">
                <Select
                  label="Filter Skema Kemitraan"
                  value={skemaFilter}
                  onChange={(e) => setSkemaFilter(e.target.value as SkemaKemitraan | '')}
                >
                  <option value="">Semua Skema</option>
                  {SKEMA_KEMITRAAN.map((skema) => (
                    <option key={skema} value={skema}>
                      {skema}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor={activeFilterId}
                  className="flex min-h-[44px] w-full items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900"
                >
                  <input
                    id={activeFilterId}
                    type="checkbox"
                    checked={activeOnly}
                    onChange={(e) => setActiveOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-400 text-[#0F42C0]"
                  />
                  <span>Hanya aktif</span>
                </label>
              </div>
            </div>
          </Card>

          {tableError ? (
            <Alert variant="error" title="Gagal Mengubah Status Negara Mitra">
              {tableError}
            </Alert>
          ) : null}

          {tableSuccess ? (
            <Alert variant="success" title="Status Negara Mitra Diperbarui">
              {tableSuccess}
            </Alert>
          ) : null}

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-slate-600" aria-hidden="true" />
                <h2 className="font-heading text-base font-bold text-slate-900">
                  Daftar Negara Mitra ({filteredItems.length})
                </h2>
              </div>
              <span className="text-xs font-medium text-slate-600">
                {skemaFilter ? `Filter: ${skemaFilter}` : 'Semua skema kemitraan'}
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-sm text-slate-700">
                Memuat daftar negara mitra dan lembaga donor...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-6 text-sm text-slate-700">
                Tidak ada negara mitra yang sesuai dengan filter atau pencarian saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-700">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Kode & Negara
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Lembaga Donor & Sektor
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Skema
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
                            {item.kode_negara}
                          </p>
                          <p className="mt-0.5 font-semibold text-slate-900">{item.nama_negara}</p>
                          <p className="mt-0.5 text-xs text-slate-600">{item.kawasan_geografis}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-slate-900">{item.lembaga_donor}</p>
                          <p className="mt-1 text-xs text-slate-600">{item.fokus_sektor}</p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <Badge
                            tone={item.skema_kemitraan === 'BILATERAL' ? 'navy' : 'gold'}
                          >
                            {item.skema_kemitraan}
                          </Badge>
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
                      ? `Sunting Negara Mitra: ${form.kode_negara || 'Terpilih'}`
                      : 'Tambah Negara Mitra'}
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
                  label="Kode Negara"
                  placeholder="Contoh: JPN, AUS, NLD"
                  maxLength={10}
                  value={form.kode_negara}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, kode_negara: e.target.value.toUpperCase() }))
                  }
                  hint="2 sampai 10 karakter huruf kapital."
                  required
                />

                <Input
                  label="Nama Negara Mitra"
                  placeholder="Contoh: Belanda"
                  maxLength={100}
                  value={form.nama_negara}
                  onChange={(e) => setForm((prev) => ({ ...prev, nama_negara: e.target.value }))}
                  required
                />

                <Input
                  label="Lembaga Donor"
                  placeholder="Contoh: Nuffic / StuNed"
                  maxLength={150}
                  value={form.lembaga_donor}
                  onChange={(e) => setForm((prev) => ({ ...prev, lembaga_donor: e.target.value }))}
                  required
                />

                <Select
                  label="Skema Kemitraan"
                  value={form.skema_kemitraan}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      skema_kemitraan: e.target.value as SkemaKemitraan,
                    }))
                  }
                >
                  {SKEMA_KEMITRAAN.map((skema) => (
                    <option key={skema} value={skema}>
                      {skema}
                    </option>
                  ))}
                </Select>

                <Input
                  label="Kawasan Geografis"
                  placeholder="Contoh: Eropa Barat"
                  maxLength={80}
                  value={form.kawasan_geografis}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, kawasan_geografis: e.target.value }))
                  }
                  required
                />

                <Input
                  label="Fokus Sektor"
                  placeholder="Contoh: Tata Kelola Air & Kebijakan Publik"
                  maxLength={150}
                  value={form.fokus_sektor}
                  onChange={(e) => setForm((prev) => ({ ...prev, fokus_sektor: e.target.value }))}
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
                  <span>Negara mitra aktif pada formulir nominasi</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="submit" variant="primary" loading={submitting} className="flex-1">
                    {submitting
                      ? 'Menyimpan...'
                      : editingId
                        ? 'Simpan Perubahan'
                        : 'Simpan Negara Mitra'}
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
                    Pengelolaan direktori negara mitra dan lembaga donor dibatasi khusus untuk
                    peran ADMIN Biro KTLN.
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Anda masuk sebagai {user?.role_name ?? user?.role ?? 'Petugas'}. Anda dapat
                    menyaring berdasarkan skema kemitraan dan memantau jumlah arsip tiap mitra di
                    samping.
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
