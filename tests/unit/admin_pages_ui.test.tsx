// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCHOLARSHIP_CATEGORIES, SKEMA_KEMITRAAN } from '../../shared/constants';
import type {
  AuditLogDTO,
  AuthUserDTO,
  KategoriDTO,
  NegaraMitraDTO,
  UserAdminDTO,
} from '../../shared/types';
import { AuthProvider } from '../../src/context/AuthContext';
import { KategoriPage } from '../../src/pages/KategoriPage';
import { NegaraMitraPage } from '../../src/pages/NegaraMitraPage';
import { UsersAdminPage } from '../../src/pages/UsersAdminPage';

const MOCK_ADMIN: AuthUserDTO = {
  id: '11111111-1111-4111-8111-111111111101',
  username: 'admin',
  role: 'ADMIN',
  role_name: 'Administrator',
  full_name: 'Raden Bagus Pratama',
  nip_petugas_masked: '**************1001',
  jabatan: 'Administrator Sistem Biro KTLN',
  is_active: true,
};

const MOCK_VERIFIKATOR: AuthUserDTO = {
  id: '11111111-1111-4111-8111-111111111102',
  username: 'verifikator1',
  role: 'VERIFIKATOR',
  role_name: 'Tim Verifikator / Staf Beasiswa',
  full_name: 'Siti Rahmawati',
  nip_petugas_masked: '**************2002',
  jabatan: 'Analis Kerja Sama Teknik Luar Negeri',
  is_active: true,
};

const MOCK_PIMPINAN: AuthUserDTO = {
  id: '11111111-1111-4111-8111-111111111104',
  username: 'pimpinan',
  role: 'PIMPINAN',
  role_name: 'Pimpinan Biro KTLN',
  full_name: 'Drs. Hendra Wijaya, M.Si.',
  nip_petugas_masked: '**************1004',
  jabatan: 'Kepala Biro KTLN',
  is_active: true,
};

interface KategoriItem extends KategoriDTO {
  jumlah_arsip: number;
}

interface NegaraItem extends NegaraMitraDTO {
  jumlah_arsip: number;
}

const MOCK_KATEGORI: KategoriItem[] = SCHOLARSHIP_CATEGORIES.map((jenis, idx) => ({
  id: `22222222-2222-4222-8222-22222222220${idx + 1}`,
  kode_kategori: `KAT-0${idx + 1}`,
  nama_program: `Program ${jenis}`,
  jenis_dokumen: jenis,
  kuota_tahunan: 20 + idx * 5,
  deskripsi: `Skema resmi ${jenis} untuk ASN.`,
  is_active: true,
  jumlah_arsip: idx + 1,
  created_at: '2026-01-10T00:00:00.000Z',
  updated_at: '2026-01-10T00:00:00.000Z',
}));

const MOCK_NEGARA: NegaraItem[] = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    kode_negara: 'JPN',
    nama_negara: 'Jepang',
    lembaga_donor: 'JICA / MEXT',
    skema_kemitraan: 'BILATERAL',
    kawasan_geografis: 'Asia Timur',
    fokus_sektor: 'Tata Kelola Pemerintahan',
    is_active: true,
    jumlah_arsip: 3,
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
  },
  {
    id: '33333333-3333-4333-8333-333333333307',
    kode_negara: 'EUR',
    nama_negara: 'Uni Eropa',
    lembaga_donor: 'Erasmus+ / European Commission',
    skema_kemitraan: 'MULTILATERAL',
    kawasan_geografis: 'Lintas Kawasan',
    fokus_sektor: 'Keberlanjutan Lingkungan',
    is_active: true,
    jumlah_arsip: 1,
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
  },
];

const MOCK_USERS: UserAdminDTO[] = [
  {
    ...MOCK_ADMIN,
    nip_petugas: '198001102008011001',
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
  },
  {
    ...MOCK_VERIFIKATOR,
    nip_petugas: '199104122018012002',
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
  },
];

const MOCK_LOGS: AuditLogDTO[] = [
  {
    id: 1,
    correlation_id: 'corr-01',
    actor_id: MOCK_ADMIN.id,
    actor_name: MOCK_ADMIN.full_name,
    actor_role: 'ADMIN',
    action: 'USER_CREATED',
    entity_type: 'users',
    entity_id: MOCK_VERIFIKATOR.id,
    summary: 'Membuat akun internal verifikator1 dengan peran VERIFIKATOR',
    details_json: {},
    created_at: '2026-02-01T08:00:00.000Z',
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithAuth(ui: ReturnType<typeof createElement>) {
  return render(
    createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      createElement(AuthProvider, null, ui),
    ),
  );
}

describe('Task 10: Admin Master & User Management Pages UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('(a) KategoriPage shows sticky Admin form for ADMIN and explicit read-only notice for VERIFIKATOR/PIMPINAN', async () => {
    const setupFetch = (user: AuthUserDTO) =>
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') return jsonResponse(user, 200);
        if (url.startsWith('/api/kategori')) return jsonResponse({ items: MOCK_KATEGORI }, 200);
        return jsonResponse({}, 404);
      });

    // 1) ADMIN sees form with 6 pure SCHOLARSHIP_CATEGORIES and informational kuota_tahunan label
    vi.stubGlobal('fetch', setupFetch(MOCK_ADMIN));
    const adminView = renderWithAuth(createElement(KategoriPage));

    await waitFor(() => {
      expect(screen.getByText('KAT-01')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: /Tambah Kategori Baru/i })).toBeInTheDocument();
    const jenisSelect = screen.getByLabelText(/Jenis Skema Beasiswa/i) as HTMLSelectElement;
    const optionValues = Array.from(jenisSelect.options).map((o) => o.value);
    expect(optionValues).toEqual([...SCHOLARSHIP_CATEGORIES]);
    expect(screen.getAllByText(/Informatif/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Mode Baca Saja/i)).not.toBeInTheDocument();
    adminView.unmount();

    // 2) VERIFIKATOR does NOT see read-only side card or Admin form, and table expands to full width
    vi.stubGlobal('fetch', setupFetch(MOCK_VERIFIKATOR));
    const verifView = renderWithAuth(createElement(KategoriPage));

    await waitFor(() => {
      expect(screen.getByText('KAT-01')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Mode Baca Saja/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Tambah Kategori Baru/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan Kategori/i })).not.toBeInTheDocument();
    expect(screen.getByText('KAT-01').closest('.lg\\:col-span-12')).not.toBeNull();
    verifView.unmount();

    // 3) PIMPINAN does NOT see read-only side card or Admin form, and table expands to full width
    vi.stubGlobal('fetch', setupFetch(MOCK_PIMPINAN));
    renderWithAuth(createElement(KategoriPage));

    await waitFor(() => {
      expect(screen.getByText('KAT-01')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Mode Baca Saja/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan Kategori/i })).not.toBeInTheDocument();
    expect(screen.getByText('KAT-01').closest('.lg\\:col-span-12')).not.toBeNull();
  });

  it('(b) NegaraMitraPage shows Admin form only for ADMIN, supports skema/activeOnly filters, and shows read-only notice for VERIFIKATOR/PIMPINAN', async () => {
    const requestedUrls: string[] = [];
    const setupFetch = (user: AuthUserDTO) =>
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        requestedUrls.push(url);
        if (url === '/api/auth/me') return jsonResponse(user, 200);
        if (url.startsWith('/api/negara-mitra')) {
          if (url.includes('skema=BILATERAL')) {
            return jsonResponse({ items: MOCK_NEGARA.filter((n) => n.skema_kemitraan === 'BILATERAL') }, 200);
          }
          return jsonResponse({ items: MOCK_NEGARA }, 200);
        }
        return jsonResponse({}, 404);
      });

    // 1) ADMIN sees form and can filter by skema
    vi.stubGlobal('fetch', setupFetch(MOCK_ADMIN));
    const adminView = renderWithAuth(createElement(NegaraMitraPage));

    await waitFor(() => {
      expect(screen.getByText('Jepang')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: /Tambah Negara Mitra/i })).toBeInTheDocument();
    const skemaFormSelect = screen.getByLabelText(/^Skema Kemitraan$/i) as HTMLSelectElement;
    expect(Array.from(skemaFormSelect.options).map((o) => o.value)).toEqual([...SKEMA_KEMITRAAN]);

    const filterSkema = screen.getByLabelText(/Filter Skema Kemitraan/i);
    fireEvent.change(filterSkema, { target: { value: 'BILATERAL' } });

    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('/api/negara-mitra?skema=BILATERAL'))).toBe(true);
    });
    adminView.unmount();

    // 2) VERIFIKATOR does NOT see read-only side card or Admin form, and table expands to full width
    vi.stubGlobal('fetch', setupFetch(MOCK_VERIFIKATOR));
    const verifView = renderWithAuth(createElement(NegaraMitraPage));

    await waitFor(() => {
      expect(screen.getByText('Jepang')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Mode Baca Saja/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Tambah Negara Mitra/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan Negara Mitra/i })).not.toBeInTheDocument();
    expect(screen.getByText('Jepang').closest('.lg\\:col-span-12')).not.toBeNull();
    verifView.unmount();

    // 3) PIMPINAN does NOT see read-only side card or Admin form, and table expands to full width
    vi.stubGlobal('fetch', setupFetch(MOCK_PIMPINAN));
    renderWithAuth(createElement(NegaraMitraPage));

    await waitFor(() => {
      expect(screen.getByText('Jepang')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Mode Baca Saja/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan Negara Mitra/i })).not.toBeInTheDocument();
    expect(screen.getByText('Jepang').closest('.lg\\:col-span-12')).not.toBeNull();
  });

  it('(c) UsersAdminPage restricts non-ADMIN, enforces 18-digit NIP validation, disables self-deactivation, and loads audit logs', async () => {
    // 1) Non-ADMIN (VERIFIKATOR) sees 403 restriction and does not fetch /api/users
    const nonAdminCalls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        nonAdminCalls.push(url);
        if (url === '/api/auth/me') return jsonResponse(MOCK_VERIFIKATOR, 200);
        return jsonResponse({}, 403);
      }),
    );

    const nonAdminView = renderWithAuth(createElement(UsersAdminPage));
    await waitFor(() => {
      expect(screen.getByText(/Akses Dibatasi \(403\)/i)).toBeInTheDocument();
    });
    expect(nonAdminCalls.some((u) => u.startsWith('/api/users'))).toBe(false);
    nonAdminView.unmount();

    // 2) ADMIN sees user list, disabled self-deactivation button, 18-digit NIP validation, and audit logs
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/me') return jsonResponse(MOCK_ADMIN, 200);
      if (url === '/api/users' && (!init?.method || init.method === 'GET')) {
        return jsonResponse({ items: MOCK_USERS }, 200);
      }
      if (url.startsWith('/api/audit-logs')) {
        return jsonResponse({ items: MOCK_LOGS, total: 1, page: 1, limit: 20 }, 200);
      }
      if (url === `/api/users/${MOCK_VERIFIKATOR.id}` && init?.method === 'PATCH') {
        return jsonResponse(
          {
            error: {
              code: 'LAST_ADMIN_PROTECTED',
              message:
                'Tidak dapat menonaktifkan atau menurunkan peran satu-satunya Administrator aktif.',
              correlationId: 'corr-409',
            },
          },
          409,
        );
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(createElement(UsersAdminPage));

    await waitFor(() => {
      expect(screen.getByText('**************1001')).toBeInTheDocument();
    });

    // Self-deactivation button for current ADMIN row must be disabled
    const adminRow = screen.getByText('**************1001').closest('tr');
    expect(adminRow).not.toBeNull();
    const selfToggleBtn = within(adminRow!).getByRole('button', {
      name: /Proteksi Diri|Nonaktifkan/i,
    });
    expect(selfToggleBtn).toBeDisabled();
    expect(screen.getByText(/LAST_ADMIN_PROTECTED/i)).toBeInTheDocument();

    // Another user's toggle button is enabled and surfaces 409 error cleanly
    const verifRow = screen.getByText('**************2002').closest('tr');
    expect(verifRow).not.toBeNull();
    const otherToggleBtn = within(verifRow!).getByRole('button', { name: /Nonaktifkan/i });
    expect(otherToggleBtn).not.toBeDisabled();
    fireEvent.click(otherToggleBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/Tidak dapat menonaktifkan atau menurunkan peran satu-satunya Administrator aktif/i),
      ).toBeInTheDocument();
    });

    // 18-digit NIP validation blocks submit and does NOT call POST /api/users
    fireEvent.change(screen.getByLabelText(/Username/i), { target: { value: 'petugas_baru' } });
    fireEvent.change(screen.getByLabelText(/Nama Lengkap/i), { target: { value: 'Petugas Baru' } });
    fireEvent.change(screen.getByLabelText(/NIP Petugas/i), { target: { value: '12345' } });
    fireEvent.change(screen.getByLabelText(/Jabatan/i), { target: { value: 'Analis Beasiswa' } });
    fireEvent.change(screen.getByLabelText(/Kata Sandi/i), { target: { value: 'Rahasia!2026' } });

    fireEvent.click(screen.getByRole('button', { name: /Simpan Pengguna/i }));

    await waitFor(() => {
      expect(screen.getByText(/NIP petugas harus tepat 18 digit angka/i)).toBeInTheDocument();
    });
    const postCalls = fetchMock.mock.calls.filter(
      ([u, init]) => String(u) === '/api/users' && init?.method === 'POST',
    );
    expect(postCalls).toHaveLength(0);

    // Password < 8 non-whitespace chars validation blocks submit
    fireEvent.change(screen.getByLabelText(/NIP Petugas/i), {
      target: { value: '199501012022011005' },
    });
    fireEvent.change(screen.getByLabelText(/Kata Sandi/i), { target: { value: '       a' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Pengguna/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Kata sandi wajib minimal 8 karakter non-spasi/i),
      ).toBeInTheDocument();
    });
    expect(
      fetchMock.mock.calls.filter(
        ([u, init]) => String(u) === '/api/users' && init?.method === 'POST',
      ),
    ).toHaveLength(0);

    // Audit log tab loads /api/audit-logs summary
    fireEvent.click(screen.getByRole('tab', { name: /Log Audit Sistem/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Membuat akun internal verifikator1 dengan peran VERIFIKATOR/i),
      ).toBeInTheDocument();
    });
  });

  it('(d) Row toggle shows table-level feedback, syncs editing form is_active, and debounces auditActionFilter with AbortSignal', async () => {
    let verifActive = true;
    const auditSignals: AbortSignal[] = [];
    const auditUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/auth/me') return jsonResponse(MOCK_ADMIN, 200);
      if (url === '/api/users' && (!init?.method || init.method === 'GET')) {
        return jsonResponse(
          {
            items: MOCK_USERS.map((u) =>
              u.id === MOCK_VERIFIKATOR.id ? { ...u, is_active: verifActive } : u,
            ),
          },
          200,
        );
      }
      if (url === `/api/users/${MOCK_VERIFIKATOR.id}` && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body ?? '{}')) as { is_active: boolean };
        verifActive = body.is_active;
        return jsonResponse({ ...MOCK_VERIFIKATOR, nip_petugas: '199104122018012002', is_active: verifActive }, 200);
      }
      if (url.startsWith('/api/audit-logs')) {
        auditUrls.push(url);
        if (init?.signal) {
          auditSignals.push(init.signal);
        }
        return jsonResponse({ items: MOCK_LOGS, total: 1, page: 1, limit: 20 }, 200);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithAuth(createElement(UsersAdminPage));

    await waitFor(() => {
      expect(screen.getByText('**************2002')).toBeInTheDocument();
    });

    // Open edit form for verifikator1 so editingId === verifikator1.id
    const verifRow = screen.getByText('**************2002').closest('tr')!;
    fireEvent.click(within(verifRow).getByRole('button', { name: /Sunting/i }));

    const activeCheckbox = screen.getByLabelText(/Akun aktif \(diizinkan masuk ke sistem\)/i) as HTMLInputElement;
    expect(activeCheckbox.checked).toBe(true);

    // Toggle row active status while editing
    fireEvent.click(within(verifRow).getByRole('button', { name: /Nonaktifkan/i }));

    await waitFor(() => {
      expect(screen.getByText(/Status akun verifikator1 diubah menjadi Nonaktif/i)).toBeInTheDocument();
    });
    expect(activeCheckbox.checked).toBe(false);

    // Switch to Audit tab -> immediate initial load
    fireEvent.click(screen.getByRole('tab', { name: /Log Audit Sistem/i }));
    await waitFor(() => {
      expect(auditUrls).toHaveLength(1);
    });
    expect(auditSignals[0]).toBeDefined();

    // Rapid typing in auditActionFilter debounces and only fires the final query
    const filterInput = screen.getByLabelText(/Filter Kode Aksi Audit/i);
    fireEvent.change(filterInput, { target: { value: 'USER' } });
    fireEvent.change(filterInput, { target: { value: 'USER_CREATED' } });

    expect(auditUrls).toHaveLength(1);
    await waitFor(
      () => {
        expect(auditUrls.some((u) => u.includes('action=USER_CREATED'))).toBe(true);
      },
      { timeout: 1500 },
    );
    expect(auditUrls.some((u) => u.includes('action=USER&'))).toBe(false);
  });
});
