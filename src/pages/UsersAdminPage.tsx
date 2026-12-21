import { Activity, Edit3, RefreshCw, ShieldAlert, UserPlus, Users } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { INTERNAL_ROLE_CODES, ROLE_LABELS } from '@shared/constants';
import type { AuditLogDTO, RoleCode, UserAdminDTO } from '@shared/types';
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
import { formatDateTimeId } from '@/lib/format';

interface UserFormState {
  username: string;
  full_name: string;
  nip_petugas: string;
  jabatan: string;
  role: RoleCode;
  password: string;
  is_active: boolean;
}

type AdminTab = 'users' | 'audit';

interface AuditLogsResponse {
  items: AuditLogDTO[];
  total: number;
  page: number;
  limit: number;
}

function createEmptyUserForm(): UserFormState {
  return {
    username: '',
    full_name: '',
    nip_petugas: '',
    jabatan: '',
    role: 'VERIFIKATOR',
    password: '',
    is_active: true,
  };
}

export function UsersAdminPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const tabIdPrefix = useId();
  const activeCheckboxId = useId();

  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [users, setUsers] = useState<UserAdminDTO[]>([]);
  const [usersLoading, setUsersLoading] = useState<boolean>(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogDTO[]>([]);
  const [auditTotal, setAuditTotal] = useState<number>(0);
  const [auditPage, setAuditPage] = useState<number>(1);
  const [auditActionFilter, setAuditActionFilter] = useState<string>('');
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UserFormState>(createEmptyUserForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableSuccess, setTableSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const auditAbortRef = useRef<AbortController | null>(null);
  const auditReqIdRef = useRef<number>(0);
  const prevAuditFilterRef = useRef<string>(auditActionFilter);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setUsersLoading(true);
    setUsersError(null);

    try {
      const res = await apiFetch<{ items: UserAdminDTO[] }>('/api/users');
      setUsers(res.items);
    } catch (err) {
      if (err instanceof ApiError) {
        setUsersError(err.message);
      } else {
        setUsersError('Gagal memuat daftar pengguna internal.');
      }
    } finally {
      setUsersLoading(false);
    }
  }, [isAdmin]);

  const loadAuditLogs = useCallback(
    async (targetPage: number, actionFilter: string) => {
      if (!isAdmin) return;
      auditAbortRef.current?.abort();
      const controller = new AbortController();
      auditAbortRef.current = controller;
      const reqId = ++auditReqIdRef.current;

      setAuditLoading(true);
      setAuditError(null);

      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          limit: '20',
        });
        if (actionFilter.trim()) {
          params.set('action', actionFilter.trim());
        }
        const res = await apiFetch<AuditLogsResponse>(`/api/audit-logs?${params.toString()}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted || reqId !== auditReqIdRef.current) {
          return;
        }
        setAuditLogs(res.items);
        setAuditTotal(res.total);
      } catch (err) {
        if (
          (err instanceof DOMException && err.name === 'AbortError') ||
          (err instanceof Error && err.name === 'AbortError') ||
          controller.signal.aborted ||
          reqId !== auditReqIdRef.current
        ) {
          return;
        }
        if (err instanceof ApiError) {
          setAuditError(err.message);
        } else {
          setAuditError('Gagal memuat log aktivitas sistem.');
        }
      } finally {
        if (!controller.signal.aborted && reqId === auditReqIdRef.current) {
          setAuditLoading(false);
        }
      }
    },
    [isAdmin],
  );

  useEffect(() => {
    if (isAdmin) {
      void loadUsers();
    }
  }, [isAdmin, loadUsers]);

  useEffect(() => {
    if (!isAdmin || activeTab !== 'audit') {
      return;
    }

    const filterChanged = prevAuditFilterRef.current !== auditActionFilter;
    prevAuditFilterRef.current = auditActionFilter;

    if (!filterChanged) {
      void loadAuditLogs(auditPage, auditActionFilter);
      return () => {
        auditAbortRef.current?.abort();
      };
    }

    const timer = window.setTimeout(() => {
      void loadAuditLogs(auditPage, auditActionFilter);
    }, 250);

    return () => {
      window.clearTimeout(timer);
      auditAbortRef.current?.abort();
    };
  }, [isAdmin, activeTab, auditPage, auditActionFilter, loadAuditLogs]);

  if (!isAdmin) {
    return (
      <Card className="p-6">
        <Alert variant="error" title="Akses Dibatasi (403)">
          Halaman Manajemen Pengguna Internal dan Log Audit Sistem dibatasi khusus untuk peran
          ADMIN Biro KTLN. Peran Anda saat ini tidak memiliki wewenang untuk membuka halaman ini.
        </Alert>
        <div className="mt-4">
          <Link
            to="/app"
            className="inline-flex min-h-[44px] items-center rounded-lg bg-[#0F42C0] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1F06AC]"
          >
            Kembali ke Beranda Ruang Kerja
          </Link>
        </div>
      </Card>
    );
  }

  const editingSelf = Boolean(editingId && user && editingId === user.id);

  const handleStartEdit = (target: UserAdminDTO) => {
    setEditingId(target.id);
    setForm({
      username: target.username,
      full_name: target.full_name,
      nip_petugas: target.nip_petugas,
      jabatan: target.jabatan,
      role: target.role,
      password: '',
      is_active: target.is_active,
    });
    setFormError(null);
    setFormSuccess(null);
    setTableError(null);
    setTableSuccess(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(createEmptyUserForm());
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);
    setTableError(null);
    setTableSuccess(null);

    const username = form.username.trim();
    const fullName = form.full_name.trim();
    const nip = form.nip_petugas.trim();
    const jabatan = form.jabatan.trim();
    const passwordRaw = form.password;
    const passwordNonSpaceLen = passwordRaw.replace(/\s+/g, '').length;

    if (!/^[a-zA-Z0-9._-]{3,60}$/.test(username)) {
      setFormError(
        'Username harus 3 sampai 60 karakter dan hanya berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
      );
      return;
    }
    if (!fullName) {
      setFormError('Nama lengkap petugas wajib diisi.');
      return;
    }
    if (!/^[0-9]{18}$/.test(nip)) {
      setFormError('NIP petugas harus tepat 18 digit angka.');
      return;
    }
    if (!jabatan) {
      setFormError('Jabatan petugas wajib diisi.');
      return;
    }
    if (!editingId) {
      if (passwordRaw.length < 8 || passwordNonSpaceLen < 8) {
        setFormError('Kata sandi wajib minimal 8 karakter non-spasi pada akun baru.');
        return;
      }
    } else if (passwordRaw.length > 0 && (passwordRaw.length < 8 || passwordNonSpaceLen < 8)) {
      setFormError('Kata sandi baru minimal 8 karakter non-spasi.');
      return;
    }

    if (editingSelf && (!form.is_active || form.role !== 'ADMIN')) {
      setFormError(
        'Proteksi diri Administrator (SELF_ACTION_FORBIDDEN): akun sendiri tidak dapat dinonaktifkan atau diturunkan perannya.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        const updatePayload: Record<string, unknown> = {
          username,
          full_name: fullName,
          nip_petugas: nip,
          jabatan,
          role: form.role,
          is_active: form.is_active,
        };
        if (passwordRaw.length > 0) {
          updatePayload.password = passwordRaw;
        }
        const updated = await apiFetch<UserAdminDTO>(`/api/users/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(updatePayload),
        });
        setFormSuccess(`Akun ${updated.username} (${updated.role}) berhasil diperbarui.`);
      } else {
        const created = await apiFetch<UserAdminDTO>('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username,
            password: passwordRaw,
            full_name: fullName,
            nip_petugas: nip,
            jabatan,
            role: form.role,
            is_active: form.is_active,
          }),
        });
        setFormSuccess(`Akun baru ${created.username} (${created.role}) berhasil dibuat.`);
      }

      setEditingId(null);
      setForm(createEmptyUserForm());
      await loadUsers();
      if (activeTab === 'audit') {
        await loadAuditLogs(auditPage, auditActionFilter);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError('Gagal menyimpan akun pengguna internal.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (target: UserAdminDTO) => {
    if (target.id === user.id) {
      return;
    }

    setTogglingId(target.id);
    setTableError(null);
    setTableSuccess(null);

    try {
      const updated = await apiFetch<UserAdminDTO>(`/api/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !target.is_active }),
      });
      if (editingId === target.id) {
        setForm((prev) => ({ ...prev, is_active: updated.is_active }));
      }
      setTableSuccess(
        `Status akun ${updated.username} diubah menjadi ${
          updated.is_active ? 'Aktif' : 'Nonaktif'
        }.`,
      );
      await loadUsers();
    } catch (err) {
      if (err instanceof ApiError) {
        setTableError(err.message);
      } else {
        setTableError('Gagal memperbarui status aktif pengguna.');
      }
    } finally {
      setTogglingId(null);
    }
  };

  const totalAuditPages = Math.max(1, Math.ceil(auditTotal / 20));

  return (
    <div className="space-y-6">
      <GlassCard className="p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Users className="h-5 w-5 text-[#0F42C0]" aria-hidden="true" />
              <h1 className="font-heading text-2xl font-bold text-slate-900">
                Manajemen Pengguna Internal & Log Audit
              </h1>
              <Badge tone="navy">Khusus ADMIN</Badge>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Pengelolaan akun internal (Administrator, Tim Verifikator, dan Pimpinan Biro KTLN)
              serta pemantauan jejak audit sistem append-only. NIP petugas ditampilkan tersamar
              sesuai UU PDP No. 27 Tahun 2022.
            </p>
          </div>

          <Button
            variant="outline"
            onClick={() => {
              if (activeTab === 'users') {
                void loadUsers();
              } else {
                void loadAuditLogs(auditPage, auditActionFilter);
              }
            }}
            loading={activeTab === 'users' ? usersLoading : auditLoading}
            disabled={activeTab === 'users' ? usersLoading : auditLoading}
            className="shrink-0"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Muat Ulang</span>
          </Button>
        </div>
      </GlassCard>

      <div
        role="tablist"
        aria-label="Submodul Administrasi Sistem"
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
      >
        <button
          id={`${tabIdPrefix}-tab-users`}
          role="tab"
          type="button"
          aria-selected={activeTab === 'users'}
          aria-controls={`${tabIdPrefix}-panel-users`}
          onClick={() => setActiveTab('users')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'users'
              ? 'bg-[#0F42C0] text-white'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>Daftar Pengguna ({users.length})</span>
        </button>

        <button
          id={`${tabIdPrefix}-tab-audit`}
          role="tab"
          type="button"
          aria-selected={activeTab === 'audit'}
          aria-controls={`${tabIdPrefix}-panel-audit`}
          onClick={() => setActiveTab('audit')}
          className={`inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
            activeTab === 'audit'
              ? 'bg-[#0F42C0] text-white'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Activity className="h-4 w-4" aria-hidden="true" />
          <span>Log Audit Sistem</span>
        </button>
      </div>

      {activeTab === 'users' ? (
        <div
          id={`${tabIdPrefix}-panel-users`}
          role="tabpanel"
          aria-labelledby={`${tabIdPrefix}-tab-users`}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          <div className="space-y-4 lg:col-span-8">
            {usersError ? (
              <Alert
                variant="error"
                title="Gagal Memuat Pengguna"
                onRetry={() => void loadUsers()}
              >
                {usersError}
              </Alert>
            ) : null}

            <Alert variant="info" title="Proteksi Diri & Administrator Aktif Terakhir">
              Sistem menerapkan proteksi SELF_ACTION_FORBIDDEN dan LAST_ADMIN_PROTECTED. Anda tidak
              dapat menonaktifkan atau menurunkan peran akun Anda sendiri maupun satu-satunya
              Administrator aktif.
            </Alert>

            {tableError ? (
              <Alert variant="error" title="Gagal Mengubah Status Pengguna">
                {tableError}
              </Alert>
            ) : null}

            {tableSuccess ? (
              <Alert variant="success" title="Status Pengguna Diperbarui">
                {tableSuccess}
              </Alert>
            ) : null}

            <Card className="overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3.5">
                <h2 className="font-heading text-base font-bold text-slate-900">
                  Akun Internal Terdaftar ({users.length})
                </h2>
              </div>

              {usersLoading ? (
                <div className="p-6 text-sm text-slate-700">
                  Memuat daftar akun pengguna internal...
                </div>
              ) : users.length === 0 ? (
                <div className="p-6 text-sm text-slate-700">
                  Belum ada akun internal yang terdaftar.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-700">
                      <tr>
                        <th scope="col" className="px-4 py-3">
                          Petugas & Jabatan
                        </th>
                        <th scope="col" className="px-4 py-3">
                          NIP (Tersamar)
                        </th>
                        <th scope="col" className="px-4 py-3">
                          Peran
                        </th>
                        <th scope="col" className="px-4 py-3">
                          Status
                        </th>
                        <th scope="col" className="px-4 py-3 text-right">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {users.map((item) => {
                        const isSelf = item.id === user.id;
                        return (
                          <tr key={item.id} className="align-top hover:bg-slate-50">
                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">
                                  {item.full_name}
                                </span>
                                {isSelf ? <Badge tone="gold">Akun Anda</Badge> : null}
                              </div>
                              <p className="mt-0.5 font-mono text-xs text-[#0F42C0]">
                                @{item.username}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-600">{item.jabatan}</p>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <span className="font-mono text-xs font-semibold text-slate-800">
                                {item.nip_petugas_masked}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <Badge
                                tone={
                                  item.role === 'ADMIN'
                                    ? 'navy'
                                    : item.role === 'PIMPINAN'
                                      ? 'gold'
                                      : 'info'
                                }
                                title={ROLE_LABELS[item.role]}
                              >
                                {item.role}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5 whitespace-nowrap">
                              <Badge tone={item.is_active ? 'success' : 'neutral'}>
                                {item.is_active ? 'Aktif' : 'Nonaktif'}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                              <div className="inline-flex flex-col items-end gap-1.5">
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
                                    disabled={isSelf || togglingId === item.id}
                                    loading={togglingId === item.id}
                                    title={
                                      isSelf
                                        ? 'Proteksi diri Administrator: akun sendiri tidak dapat dinonaktifkan (SELF_ACTION_FORBIDDEN / LAST_ADMIN_PROTECTED).'
                                        : undefined
                                    }
                                    onClick={() => void handleToggleActive(item)}
                                  >
                                    {isSelf
                                      ? 'Proteksi Diri'
                                      : item.is_active
                                        ? 'Nonaktifkan'
                                        : 'Aktifkan'}
                                  </Button>
                                </div>
                                {isSelf ? (
                                  <span className="text-[11px] font-medium text-slate-600">
                                    Akun aktif sendiri terkunci (proteksi diri)
                                  </span>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <aside className="lg:col-span-4">
            <Card className="p-5 lg:sticky lg:top-24">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    {editingId
                      ? `Sunting Pengguna: ${form.username}`
                      : 'Tambah Pengguna Internal'}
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
                  <Alert variant="error" title="Gagal Memproses Akun">
                    {formError}
                  </Alert>
                ) : null}

                {formSuccess ? (
                  <Alert variant="success" title="Akun Tersimpan">
                    {formSuccess}
                  </Alert>
                ) : null}

                <Input
                  label="Username"
                  placeholder="Contoh: verifikator3"
                  maxLength={60}
                  value={form.username}
                  onChange={(e) => setForm((prev) => ({ ...prev, username: e.target.value }))}
                  required
                />

                <Input
                  label="Nama Lengkap"
                  placeholder="Nama lengkap dan gelar petugas"
                  maxLength={120}
                  value={form.full_name}
                  onChange={(e) => setForm((prev) => ({ ...prev, full_name: e.target.value }))}
                  required
                />

                <Input
                  label="NIP Petugas (18 Digit Angka)"
                  placeholder="199001012020011001"
                  inputMode="numeric"
                  maxLength={18}
                  value={form.nip_petugas}
                  onChange={(e) => setForm((prev) => ({ ...prev, nip_petugas: e.target.value }))}
                  hint="Tepat 18 digit angka; hanya 4 digit terakhir yang ditampilkan di daftar."
                  required
                />

                <Input
                  label="Jabatan"
                  placeholder="Analis Kerja Sama Teknik Luar Negeri"
                  maxLength={120}
                  value={form.jabatan}
                  onChange={(e) => setForm((prev) => ({ ...prev, jabatan: e.target.value }))}
                  required
                />

                <Select
                  label="Peran (RBAC)"
                  value={form.role}
                  disabled={editingSelf}
                  onChange={(e) => setForm((prev) => ({ ...prev, role: e.target.value as RoleCode }))}
                >
                  {INTERNAL_ROLE_CODES.map((roleCode) => (
                    <option key={roleCode} value={roleCode}>
                      {roleCode} ({ROLE_LABELS[roleCode]})
                    </option>
                  ))}
                </Select>
                {editingSelf ? (
                  <p className="text-xs font-medium text-amber-900">
                    Peran akun sendiri tidak dapat diturunkan (SELF_ACTION_FORBIDDEN).
                  </p>
                ) : null}

                <Input
                  label={editingId ? 'Kata Sandi Baru (Opsional)' : 'Kata Sandi'}
                  type="password"
                  placeholder={
                    editingId
                      ? 'Kosongkan jika tidak mengubah kata sandi'
                      : 'Minimal 8 karakter non-spasi'
                  }
                  value={form.password}
                  onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                  required={!editingId}
                />

                <label
                  htmlFor={activeCheckboxId}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-900"
                >
                  <input
                    id={activeCheckboxId}
                    type="checkbox"
                    disabled={editingSelf}
                    checked={form.is_active}
                    onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-400 text-[#0F42C0]"
                  />
                  <span>Akun aktif (diizinkan masuk ke sistem)</span>
                </label>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="submit" variant="primary" loading={submitting} className="flex-1">
                    {submitting
                      ? 'Menyimpan...'
                      : editingId
                        ? 'Simpan Perubahan'
                        : 'Simpan Pengguna'}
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
        </div>
      ) : (
        <div
          id={`${tabIdPrefix}-panel-audit`}
          role="tabpanel"
          aria-labelledby={`${tabIdPrefix}-tab-audit`}
          className="space-y-4"
        >
          <Card className="p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full sm:max-w-xs">
                <Input
                  label="Filter Kode Aksi Audit"
                  placeholder="Contoh: USER_CREATED, DUPLICATE_BLOCKED"
                  value={auditActionFilter}
                  onChange={(e) => {
                    setAuditPage(1);
                    setAuditActionFilter(e.target.value);
                  }}
                />
              </div>
              <p className="text-xs font-medium text-slate-600">
                Total entri tercatat: {auditTotal} log (append-only, dilindungi trigger basis
                data)
              </p>
            </div>
          </Card>

          {auditError ? (
            <Alert
              variant="error"
              title="Gagal Memuat Log Audit"
              onRetry={() => void loadAuditLogs(auditPage, auditActionFilter)}
            >
              {auditError}
            </Alert>
          ) : null}

          <Card className="overflow-hidden">
            {auditLoading ? (
              <div className="p-6 text-sm text-slate-700">Memuat catatan audit sistem...</div>
            ) : auditLogs.length === 0 ? (
              <div className="p-6 text-sm text-slate-700">
                Tidak ada log aktivitas yang sesuai dengan filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-700">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Waktu
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Aksi
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Aktor
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Ringkasan Aktivitas
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {auditLogs.map((log) => (
                      <tr key={String(log.id)} className="align-top hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                          {formatDateTimeId(log.created_at)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            tone={
                              log.action === 'DUPLICATE_BLOCKED'
                                ? 'danger'
                                : log.action === 'NOMINASI_ENDORSED'
                                  ? 'success'
                                  : 'neutral'
                            }
                          >
                            {log.action}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-slate-800">
                          {log.actor_name ? `${log.actor_name} (${log.actor_role})` : log.actor_role}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-900">{log.summary}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                            Entitas: {log.entity_type} | ID Korelasi: {log.correlation_id}
                          </p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {auditTotal > 20 ? (
              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm">
                <span className="text-xs font-medium text-slate-700">
                  Halaman {auditPage} dari {totalAuditPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={auditPage <= 1 || auditLoading}
                    onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  >
                    Sebelumnya
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={auditPage >= totalAuditPages || auditLoading}
                    onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            ) : null}
          </Card>

          <div className="flex items-center gap-2 text-xs text-slate-600">
            <ShieldAlert className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <span>
              Log aktivitas bersifat tetap (immutable) dan tidak memuat kata sandi ataupun NIP utuh
              18 digit.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
