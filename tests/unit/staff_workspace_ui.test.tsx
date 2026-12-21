// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ENDORSEMENT_MODE_SIMULATION,
  ENDORSEMENT_SIMULATION_LABEL,
  SCHOLARSHIP_CATEGORIES,
} from '../../shared/constants';
import { getScholarshipFormConfig } from '../../shared/scholarshipForms';
import type {
  AuthUserDTO,
  DashboardStatsDTO,
  KategoriDTO,
  NegaraMitraDTO,
  NominasiDTO,
  PicOptionDTO,
} from '../../shared/types';
import { ModalDialog } from '../../src/components/ui/Primitives';
import { AgencyGroupedView } from '../../src/components/nominasi/AgencyGroupedView';
import { NominasiFormModal } from '../../src/components/nominasi/NominasiFormModal';
import { NominasiTableView } from '../../src/components/nominasi/NominasiTableView';
import { VerifikasiDisposisiModal } from '../../src/components/nominasi/VerifikasiDisposisiModal';
import { AuthProvider } from '../../src/context/AuthContext';
import { DashboardPage } from '../../src/pages/DashboardPage';
import { InternalBerandaPage } from '../../src/pages/InternalBerandaPage';
import { ManajemenNominasiPage } from '../../src/pages/ManajemenNominasiPage';

const MOCK_ADMIN: AuthUserDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  role: 'ADMIN',
  role_name: 'Administrator',
  full_name: 'Rina Kusuma',
  nip_petugas_masked: '**************0001',
  jabatan: 'Kepala Subbagian Sistem Informasi',
  is_active: true,
};

const MOCK_VERIFIKATOR: AuthUserDTO = {
  id: '00000000-0000-4000-8000-000000000002',
  username: 'verifikator1',
  role: 'VERIFIKATOR',
  role_name: 'Tim Verifikator / Staf Beasiswa',
  full_name: 'Budi Santoso',
  nip_petugas_masked: '**************0002',
  jabatan: 'Analis Kerja Sama Teknik Luar Negeri',
  is_active: true,
};

const MOCK_PIMPINAN: AuthUserDTO = {
  id: '00000000-0000-4000-8000-000000000003',
  username: 'pimpinan',
  role: 'PIMPINAN',
  role_name: 'Pimpinan Biro KTLN',
  full_name: 'Dr. Hendra Wijaya',
  nip_petugas_masked: '**************0003',
  jabatan: 'Kepala Biro KTLN',
  is_active: true,
};

const MOCK_KATEGORI: KategoriDTO[] = SCHOLARSHIP_CATEGORIES.map((jenis, idx) => ({
  id: `22222222-2222-4222-8222-22222222220${idx + 1}`,
  kode_kategori: `KAT-0${idx + 1}`,
  nama_program: `${jenis} 2026`,
  jenis_dokumen: jenis,
  kuota_tahunan: 20 + idx * 5,
  deskripsi: `Deskripsi resmi ${jenis}`,
  is_active: true,
  created_at: '2026-01-10T00:00:00.000Z',
  updated_at: '2026-01-10T00:00:00.000Z',
}));

const MOCK_NEGARA: NegaraMitraDTO[] = [
  {
    id: '33333333-3333-4333-8333-333333333301',
    kode_negara: 'JPN',
    nama_negara: 'Jepang',
    lembaga_donor: 'JICA',
    skema_kemitraan: 'BILATERAL',
    kawasan_geografis: 'Asia Timur',
    fokus_sektor: 'Kebijakan Publik',
    is_active: true,
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
  },
  {
    id: '33333333-3333-4333-8333-333333333302',
    kode_negara: 'AUS',
    nama_negara: 'Australia',
    lembaga_donor: 'DFAT Australia Awards',
    skema_kemitraan: 'BILATERAL',
    kawasan_geografis: 'Oseania',
    fokus_sektor: 'Tata Kelola',
    is_active: true,
    created_at: '2026-01-10T00:00:00.000Z',
    updated_at: '2026-01-10T00:00:00.000Z',
  },
];

const MOCK_PIC_OPTIONS: PicOptionDTO[] = [
  {
    id: MOCK_VERIFIKATOR.id,
    full_name: MOCK_VERIFIKATOR.full_name,
    jabatan: MOCK_VERIFIKATOR.jabatan,
  },
];

const MOCK_DASHBOARD: DashboardStatsDTO = {
  kpi: {
    total_nominasi: 12,
    terverifikasi: 3,
    perlu_revisi: 2,
    disahkan: 4,
    ditolak: 1,
    duplicate_blocked: 5,
  },
  by_kategori: MOCK_KATEGORI.map((kat, idx) => ({
    kategori_id: kat.id,
    nama_program: kat.nama_program,
    jenis_dokumen: kat.jenis_dokumen,
    kuota_tahunan: kat.kuota_tahunan,
    total: 3 - (idx % 3),
  })),
  by_disposisi: {
    BELUM: 4,
    BARU: 2,
    DIPROSES: 3,
    SELESAI: 3,
  },
  top_negara: [
    { negara_mitra_id: 'n1', nama_negara: 'Jepang', skema_kemitraan: 'BILATERAL', total: 4 },
    { negara_mitra_id: 'n2', nama_negara: 'Australia', skema_kemitraan: 'BILATERAL', total: 3 },
    { negara_mitra_id: 'n3', nama_negara: 'Belanda', skema_kemitraan: 'BILATERAL', total: 2 },
    { negara_mitra_id: 'n4', nama_negara: 'Jerman', skema_kemitraan: 'BILATERAL', total: 2 },
    { negara_mitra_id: 'n5', nama_negara: 'Singapura', skema_kemitraan: 'MULTILATERAL', total: 1 },
  ],
  recent_logs: [
    {
      id: 101,
      correlation_id: 'corr-101',
      actor_id: MOCK_VERIFIKATOR.id,
      actor_name: MOCK_VERIFIKATOR.full_name,
      actor_role: 'VERIFIKATOR',
      action: 'DUPLICATE_BLOCKED',
      entity_type: 'nominasi',
      entity_id: '44444444-4444-4444-8444-444444444401',
      summary: 'Blokir duplikasi MOV-3 untuk surat B-101/KTLN/05/2026 NIP **************1001',
      details_json: {},
      created_at: '2026-05-20T09:00:00.000Z',
    },
  ],
};

function makeNominasi(overrides: Partial<NominasiDTO> = {}): NominasiDTO {
  return {
    id: '44444444-4444-4444-8444-444444444401',
    nomor_surat: 'B-101/KTLN/SETNEG/2026',
    nomor_surat_norm: 'B-101/KTLN/SETNEG/2026',
    tanggal_surat: '2026-05-10',
    tahun_anggaran: 2026,
    perihal: 'Pengusulan Beasiswa Magister Luar Negeri',
    instansi_pengusul: 'Kementerian Keuangan',
    nama_peserta: 'Andi Wijaya Kusuma',
    nip_peserta_masked: '**************1001',
    jabatan_peserta: 'Analis Kebijakan',
    kategori_id: MOCK_KATEGORI[0].id,
    kategori_kode: MOCK_KATEGORI[0].kode_kategori,
    kategori_nama: MOCK_KATEGORI[0].nama_program,
    kategori_jenis: MOCK_KATEGORI[0].jenis_dokumen,
    negara_mitra_id: MOCK_NEGARA[0].id,
    negara_kode: MOCK_NEGARA[0].kode_negara,
    negara_nama: MOCK_NEGARA[0].nama_negara,
    lembaga_donor: MOCK_NEGARA[0].lembaga_donor,
    pdf_original_name: 'berkas-andi.pdf',
    pdf_size_bytes: 256000,
    pdf_sha256: 'abc123def456',
    pdf_version: 1,
    status_alur: 'TERDAFTAR',
    checklist_syarat: {
      surat_pengantar_kl: false,
      sk_nip_asn: false,
      loa_undangan_donor: false,
      sertifikat_bahasa: false,
      surat_tugas_belajar: false,
    },
    verifikator_id: null,
    verifikator_name: null,
    catatan_verifikasi_internal: null,
    catatan_revisi_publik: null,
    verified_at: null,
    disposisi_status: 'BELUM',
    pic_user_id: null,
    pic_name: null,
    instruksi_disposisi: null,
    pimpinan_id: null,
    pimpinan_name: null,
    disposed_at: null,
    pengesahan_nomor: null,
    pengesahan_digest_sha256: null,
    pengesahan_mode: null,
    endorsed_at: null,
    alasan_terminal: null,
    terminal_from_status: null,
    created_by: MOCK_VERIFIKATOR.id,
    row_version: 1,
    created_at: '2026-05-10T08:00:00.000Z',
    updated_at: '2026-05-10T08:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

describe('Task 9: Internal Staff Workspace UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('(a) DashboardPage renders 4 KPI cards (with DUPLICATE_BLOCKED), 6 pure scholarship category bars, 3 disposition strips, top 5 partner countries, and recent logs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/dashboard') {
          return jsonResponse(MOCK_DASHBOARD, 200, { 'X-Query-Time-Ms': '14.2' });
        }
        return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', correlationId: 'x' } }, 404);
      }),
    );

    render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(DashboardPage),
      ),
    );

    await waitFor(() => {
      expect(screen.getByText('Total Nominasi')).toBeInTheDocument();
    });

    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('Terverifikasi / Disposisi')).toBeInTheDocument();
    expect(screen.getByText('Perlu Revisi')).toBeInTheDocument();
    const dupLabel = screen.getByText('Duplikasi Dicegah (MOV-3)');
    expect(dupLabel).toBeInTheDocument();
    expect(within(dupLabel.closest('div')!.parentElement!).getByText('5')).toBeInTheDocument();

    for (const category of SCHOLARSHIP_CATEGORIES) {
      expect(screen.getAllByText(new RegExp(category, 'i')).length).toBeGreaterThan(0);
    }

    expect(screen.getAllByText(/Disposisi Baru/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Diproses/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Selesai/i).length).toBeGreaterThan(0);

    expect(screen.getByText('Jepang')).toBeInTheDocument();
    expect(screen.getByText('Australia')).toBeInTheDocument();
    expect(screen.getByText('Belanda')).toBeInTheDocument();
    expect(screen.getByText('Jerman')).toBeInTheDocument();
    expect(screen.getByText('Singapura')).toBeInTheDocument();

    expect(screen.getByText(/Blokir duplikasi MOV-3 untuk surat/i)).toBeInTheDocument();
  });

  it('(b) NominasiTableView and ManajemenNominasiPage display real X-Query-Time-Ms badge and enforce role-gated action buttons (ADMIN, VERIFIKATOR, PIMPINAN)', async () => {
    const sampleItems: NominasiDTO[] = [
      makeNominasi({
        id: '44444444-4444-4444-8444-444444444401',
        nomor_surat: 'B-101/KTLN/SETNEG/2026',
        status_alur: 'TERDAFTAR',
        disposisi_status: 'BELUM',
      }),
      makeNominasi({
        id: '44444444-4444-4444-8444-444444444402',
        nomor_surat: 'B-102/KTLN/SETNEG/2026',
        status_alur: 'DISPOSISI_DIPROSES',
        disposisi_status: 'SELESAI',
        pic_user_id: MOCK_VERIFIKATOR.id,
        pic_name: MOCK_VERIFIKATOR.full_name,
      }),
      makeNominasi({
        id: '44444444-4444-4444-8444-444444444403',
        nomor_surat: 'B-103/KTLN/SETNEG/2026',
        status_alur: 'DISAHKAN',
        disposisi_status: 'SELESAI',
        pengesahan_nomor: 'BSRE-SIM-2026-000001',
        pengesahan_mode: ENDORSEMENT_MODE_SIMULATION,
      }),
    ];

    // 1) Direct NominasiTableView check for X-Query-Time-Ms and role gating
    const tableRender = render(
      createElement(NominasiTableView, {
        items: sampleItems,
        total: sampleItems.length,
        page: 1,
        limit: 10,
        loading: false,
        error: null,
        queryTimeMs: 18.7,
        userRole: 'ADMIN',
        userId: MOCK_ADMIN.id,
        onRetry: vi.fn(),
        onPageChange: vi.fn(),
        onLimitChange: vi.fn(),
        onOpenDetail: vi.fn(),
        onEdit: vi.fn(),
        onDeleteRequest: vi.fn(),
      }),
    );

    expect(screen.getByText(/18\.7\s*ms/i)).toBeInTheDocument();
    // ADMIN sees Hapus only on non-DISAHKAN rows (2 rows) and never Sunting
    expect(screen.getAllByRole('button', { name: /Hapus/i })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Sunting/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Telaah \/ Detail/i })).toHaveLength(3);
    tableRender.unmount();

    // 2) Full ManajemenNominasiPage check for VERIFIKATOR vs PIMPINAN
    const setupRoleFetch = (user: AuthUserDTO) =>
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') return jsonResponse(user, 200);
        if (url.startsWith('/api/kategori')) return jsonResponse({ items: MOCK_KATEGORI }, 200);
        if (url.startsWith('/api/negara-mitra')) return jsonResponse({ items: MOCK_NEGARA }, 200);
        if (url.startsWith('/api/nominasi?')) {
          return jsonResponse(
            { items: sampleItems, total: sampleItems.length, page: 1, limit: 10 },
            200,
            { 'X-Query-Time-Ms': '23.4' },
          );
        }
        return jsonResponse({ items: [] }, 200);
      });

    vi.stubGlobal('fetch', setupRoleFetch(MOCK_VERIFIKATOR));
    const verifView = render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(AuthProvider, null, createElement(ManajemenNominasiPage)),
      ),
    );

    await waitFor(() => {
      expect(screen.getByText(/23\.4\s*ms/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Tambah Nominasi/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Sunting/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /Verifikasi/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Hapus/i })).not.toBeInTheDocument();
    verifView.unmount();

    vi.stubGlobal('fetch', setupRoleFetch(MOCK_PIMPINAN));
    render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(AuthProvider, null, createElement(ManajemenNominasiPage)),
      ),
    );

    await waitFor(() => {
      expect(screen.getByText(/23\.4\s*ms/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Tambah Nominasi/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sunting/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Hapus/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Disposisi \/ Sahkan/i }).length).toBeGreaterThan(0);
  });

  it('(c) NominasiFormModal calls /api/nominasi/check-duplicate before uploading PDF and handles 409 hard/soft duplicate messages', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/kategori')) return jsonResponse({ items: MOCK_KATEGORI }, 200);
      if (url.startsWith('/api/negara-mitra')) return jsonResponse({ items: MOCK_NEGARA }, 200);
      if (url === '/api/nominasi/check-duplicate' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}')) as { nomor_surat?: string };
        if (body.nomor_surat === 'B-DUP-HARD/2026') {
          return jsonResponse(
            {
              has_soft_duplicate: false,
              hard_conflict: {
                code: 'DUPLICATE_SURAT_NIP',
                message:
                  'Nominasi ditolak (MOV-3): kombinasi Nomor Surat Pengantar dan NIP peserta sudah terdaftar aktif.',
                existing_id: '44444444-4444-4444-8444-444444444401',
                nomor_surat: 'B-DUP-HARD/2026',
              },
              matches: [],
            },
            200,
          );
        }
        return jsonResponse({ has_soft_duplicate: false, hard_conflict: null, matches: [] }, 200);
      }
      if (url === '/api/nominasi' && init?.method === 'POST') {
        return jsonResponse(
          {
            error: {
              code: 'DUPLICATE_NIP_PROGRAM_YEAR',
              message:
                'Nominasi ditolak (MOV-3): NIP peserta sudah memiliki nominasi aktif pada kategori dan tahun anggaran yang sama.',
              correlationId: 'dup-409',
            },
          },
          409,
        );
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      createElement(NominasiFormModal, {
        open: true,
        nominasiId: null,
        onClose: vi.fn(),
        onSuccess: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Kategori Beasiswa/i)).not.toBeDisabled();
    });

    const nomorInput = screen.getByLabelText(/Nomor Surat Pengantar/i);
    const tanggalInput = screen.getByLabelText(/Tanggal Surat/i);
    const tahunInput = screen.getByLabelText(/Tahun Anggaran/i);
    const perihalInput = screen.getByLabelText(/Perihal Surat/i);
    const instansiSelect = screen.getByLabelText(/Instansi Pengusul/i);
    const namaInput = screen.getByLabelText(/Nama Peserta/i);
    const nipInput = screen.getByLabelText(/NIP Peserta/i);
    const jabatanInput = screen.getByLabelText(/Jabatan Peserta/i);
    const kategoriSelect = screen.getByLabelText(/Kategori Beasiswa/i);
    const negaraSelect = screen.getByLabelText(/Negara Mitra/i);
    const fileInput = screen.getByLabelText(/Unggah PDF Nominasi/i);

    fireEvent.change(nomorInput, { target: { value: 'B-DUP-HARD/2026' } });
    fireEvent.change(tanggalInput, { target: { value: '2026-05-15' } });
    fireEvent.change(tahunInput, { target: { value: '2026' } });
    fireEvent.change(perihalInput, { target: { value: 'Pengusulan Beasiswa S2' } });
    fireEvent.change(instansiSelect, { target: { value: 'Kementerian Keuangan' } });
    fireEvent.change(namaInput, { target: { value: 'Dewi Lestari' } });
    fireEvent.change(nipInput, { target: { value: '199105052020012002' } });
    fireEvent.change(jabatanInput, { target: { value: 'Analis Anggaran' } });
    fireEvent.change(kategoriSelect, { target: { value: MOCK_KATEGORI[0].id } });
    fireEvent.change(negaraSelect, { target: { value: MOCK_NEGARA[0].id } });

    const pdfFile = new File(['%PDF-1.4\n%%EOF'], 'nominasi.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });

    const submitBtn = screen.getByRole('button', { name: /Simpan Nominasi/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/DUPLICATE_SURAT_NIP|kombinasi Nomor Surat Pengantar/i)).toBeInTheDocument();
    });

    // Verify check-duplicate was called and POST /api/nominasi upload was NOT called on hard conflict
    const calledUrls = fetchMock.mock.calls.map(([u, init]) => `${init?.method ?? 'GET'} ${String(u)}`);
    expect(calledUrls).toContain('POST /api/nominasi/check-duplicate');
    expect(calledUrls).not.toContain('POST /api/nominasi');

    // Now test server 409 handling when check-duplicate passes but server rejects with 409
    fireEvent.change(nomorInput, { target: { value: 'B-999/KTLN/2026' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/NIP peserta sudah memiliki nominasi aktif pada kategori dan tahun anggaran yang sama/i),
      ).toBeInTheDocument();
    });
  });

  it('(d) VerifikasiDisposisiModal renders 3 tabs (iframe PDF preview, 5-item checklist, PIC + password-confirmed Stage 04 endorsement with OFFLINE_SIMULATION label)', async () => {
    const endorseCalled = vi.fn();
    const detailReadyForEndorse = makeNominasi({
      id: '44444444-4444-4444-8444-444444444410',
      nomor_surat: 'B-110/KTLN/SETNEG/2026',
      status_alur: 'DISPOSISI_DIPROSES',
      disposisi_status: 'SELESAI',
      pic_user_id: MOCK_VERIFIKATOR.id,
      pic_name: MOCK_VERIFIKATOR.full_name,
      instruksi_disposisi: 'Proses pengesahan akhir',
      checklist_syarat: {
        surat_pengantar_kl: true,
        sk_nip_asn: true,
        loa_undangan_donor: true,
        sertifikat_bahasa: true,
        surat_tugas_belajar: true,
      },
      row_version: 5,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === `/api/nominasi/${detailReadyForEndorse.id}`) {
          return jsonResponse(detailReadyForEndorse, 200);
        }
        if (url === '/api/users/pic-options') {
          return jsonResponse({ items: MOCK_PIC_OPTIONS }, 200);
        }
        if (url === `/api/nominasi/${detailReadyForEndorse.id}/endorse` && init?.method === 'POST') {
          endorseCalled(JSON.parse(String(init.body ?? '{}')));
          return jsonResponse(
            {
              ...detailReadyForEndorse,
              status_alur: 'DISAHKAN',
              pengesahan_nomor: 'BSRE-SIM-2026-000110',
              pengesahan_digest_sha256: 'deadbeef12345678',
              pengesahan_mode: ENDORSEMENT_MODE_SIMULATION,
              endorsed_at: '2026-05-22T10:00:00.000Z',
              row_version: 6,
            },
            200,
          );
        }
        return jsonResponse({}, 404);
      }),
    );

    render(
      createElement(VerifikasiDisposisiModal, {
        open: true,
        nominasiId: detailReadyForEndorse.id,
        user: MOCK_PIMPINAN,
        onClose: vi.fn(),
        onUpdated: vi.fn(),
        onRequestEditRevision: vi.fn(),
      }),
    );

    // Tab 1: iframe PDF preview
    await waitFor(() => {
      const iframe = document.querySelector('iframe');
      expect(iframe).not.toBeNull();
      expect(iframe?.getAttribute('src')).toBe(`/api/nominasi/${detailReadyForEndorse.id}/pdf`);
    });

    // Tab 2: 5-item checklist (dynamically tailored to kategori_jenis)
    const tab2 = screen.getByRole('tab', { name: /Verifikasi 5 Syarat/i });
    fireEvent.click(tab2);
    const expectedChecklistLabels = getScholarshipFormConfig(
      detailReadyForEndorse.kategori_jenis,
    ).checklistLabels;
    for (const label of Object.values(expectedChecklistLabels)) {
      expect(screen.getByText((content) => content.includes(label))).toBeInTheDocument();
    }

    // Tab 3: Disposisi & Stage 04 endorsement with OFFLINE_SIMULATION disclaimer and password re-confirmation
    const tab3 = screen.getByRole('tab', { name: /Disposisi & Pengesahan Tahap 04/i });
    fireEvent.click(tab3);

    const panel3 = screen.getByRole('tabpanel');
    expect(within(panel3).getByText(ENDORSEMENT_SIMULATION_LABEL)).toBeInTheDocument();

    const passwordInput = within(panel3).getByLabelText(/Kata Sandi Konfirmasi Pimpinan/i);
    fireEvent.change(passwordInput, { target: { value: 'PimpinanKtln!2026' } });

    const endorseBtn = within(panel3).getByRole('button', { name: /Sahkan Nominasi/i });
    fireEvent.click(endorseBtn);

    await waitFor(() => {
      expect(endorseCalled).toHaveBeenCalledWith({
        row_version: 5,
        password: 'PimpinanKtln!2026',
      });
    });
  });

  it('(e) InternalBerandaPage, AgencyGroupedView, and Perbarui PDF Revisi handoff work cleanly without role-switcher', async () => {
    const revisiNominasi = makeNominasi({
      id: '44444444-4444-4444-8444-444444444420',
      nomor_surat: 'B-120/KTLN/SETNEG/2026',
      status_alur: 'PERLU_REVISI',
      catatan_revisi_publik: 'Mohon lampirkan surat tugas belajar yang ditandatangani.',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') return jsonResponse(MOCK_VERIFIKATOR, 200);
        if (url === '/api/dashboard') return jsonResponse(MOCK_DASHBOARD, 200);
        if (url.startsWith('/api/nominasi/agencies-summary')) {
          return jsonResponse(
            {
              items: [
                {
                  instansi_pengusul: 'Kementerian Keuangan',
                  total: 3,
                  terdaftar: 1,
                  perlu_revisi: 1,
                  terverifikasi: 1,
                  disposisi: 0,
                  disahkan: 0,
                  ditolak: 0,
                },
              ],
            },
            200,
          );
        }
        if (url === '/api/nominasi/queue') {
          return jsonResponse({ items: [revisiNominasi] }, 200);
        }
        if (url.startsWith('/api/nominasi?')) {
          return jsonResponse({ items: [revisiNominasi], total: 1, page: 1, limit: 10 }, 200);
        }
        if (url === `/api/nominasi/${revisiNominasi.id}`) {
          return jsonResponse(revisiNominasi, 200);
        }
        return jsonResponse({ items: [] }, 200);
      }),
    );

    const berandaView = render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(AuthProvider, null, createElement(InternalBerandaPage)),
      ),
    );

    await waitFor(() => {
      expect(screen.getByText(/Selamat bertugas, Budi Santoso/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Analis Kerja Sama Teknik Luar Negeri/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Pilih Peran|Ganti Peran|Role Switcher/i)).not.toBeInTheDocument();
    expect(screen.getByText('B-120/KTLN/SETNEG/2026')).toBeInTheDocument();
    berandaView.unmount();

    const onSelectAgency = vi.fn();
    const onExportAgencyCsv = vi.fn();
    const agencyView = render(
      createElement(AgencyGroupedView, {
        filters: {},
        refreshTick: 0,
        exportingAgency: null,
        onSelectAgency,
        onExportAgencyCsv,
      }),
    );

    await waitFor(() => {
      expect(screen.getByText('Kementerian Keuangan')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Lihat Berkas/i }));
    expect(onSelectAgency).toHaveBeenCalledWith('Kementerian Keuangan');
    agencyView.unmount();

    const onRequestEditRevision = vi.fn();
    render(
      createElement(VerifikasiDisposisiModal, {
        open: true,
        nominasiId: revisiNominasi.id,
        user: MOCK_VERIFIKATOR,
        onClose: vi.fn(),
        onUpdated: vi.fn(),
        onRequestEditRevision,
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Perbarui PDF Revisi/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Perbarui PDF Revisi/i }));
    expect(onRequestEditRevision).toHaveBeenCalledWith(revisiNominasi.id);
  });

  it('(f) Fix Round 1: tahun_anggaran partial input skips 422 queries, TERVERIFIKASI disables Lolos Verifikasi, and AgencyGroupedView avoids spurious refetches on re-render', async () => {
    const nominasiUrls: string[] = [];
    let agencyFetchCount = 0;

    const terverifikasiRecord = makeNominasi({
      id: '44444444-4444-4444-8444-444444444430',
      nomor_surat: 'B-130/KTLN/SETNEG/2026',
      status_alur: 'TERVERIFIKASI',
      checklist_syarat: {
        surat_pengantar_kl: true,
        sk_nip_asn: true,
        loa_undangan_donor: true,
        sertifikat_bahasa: true,
        surat_tugas_belajar: true,
      },
      row_version: 2,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') return jsonResponse(MOCK_VERIFIKATOR, 200);
        if (url.startsWith('/api/kategori')) return jsonResponse({ items: MOCK_KATEGORI }, 200);
        if (url.startsWith('/api/negara-mitra')) return jsonResponse({ items: MOCK_NEGARA }, 200);
        if (url.startsWith('/api/nominasi/agencies-summary')) {
          agencyFetchCount += 1;
          return jsonResponse(
            {
              items: [
                {
                  instansi_pengusul: 'Kementerian Keuangan',
                  total: 1,
                  terdaftar: 0,
                  perlu_revisi: 0,
                  terverifikasi: 1,
                  disposisi: 0,
                  disahkan: 0,
                  ditolak: 0,
                },
              ],
            },
            200,
          );
        }
        if (url.startsWith('/api/nominasi?')) {
          nominasiUrls.push(url);
          return jsonResponse({ items: [terverifikasiRecord], total: 1, page: 1, limit: 10 }, 200);
        }
        if (url === `/api/nominasi/${terverifikasiRecord.id}`) {
          return jsonResponse(terverifikasiRecord, 200);
        }
        return jsonResponse({ items: [] }, 200);
      }),
    );

    // 1) Partial tahun_anggaran input must NOT send tahun_anggaran=202
    const pageView = render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(AuthProvider, null, createElement(ManajemenNominasiPage)),
      ),
    );

    await waitFor(() => {
      expect(nominasiUrls.length).toBeGreaterThan(0);
    });

    const tahunInput = screen.getByLabelText(/Tahun Anggaran/i);
    fireEvent.change(tahunInput, { target: { value: '202' } });
    await waitFor(() => {
      expect((tahunInput as HTMLInputElement).value).toBe('202');
    });
    expect(nominasiUrls.some((u) => u.includes('tahun_anggaran=202&') || u.endsWith('tahun_anggaran=202'))).toBe(false);

    fireEvent.change(tahunInput, { target: { value: '2026' } });
    await waitFor(() => {
      expect(nominasiUrls.some((u) => u.includes('tahun_anggaran=2026'))).toBe(true);
    });
    pageView.unmount();

    // 2) TERVERIFIKASI on Tab 2 keeps Lolos Verifikasi disabled while Kembalikan ke Revisi remains enabled
    const modalView = render(
      createElement(VerifikasiDisposisiModal, {
        open: true,
        nominasiId: terverifikasiRecord.id,
        initialTab: 'verify',
        user: MOCK_VERIFIKATOR,
        onClose: vi.fn(),
        onUpdated: vi.fn(),
        onRequestEditRevision: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(screen.getByText(/Berkas sudah berstatus TERVERIFIKASI/i)).toBeInTheDocument();
    });

    const lolosBtn = screen.getByRole('button', { name: /Lolos Verifikasi \(TERVERIFIKASI\)/i });
    const revisiBtn = screen.getByRole('button', { name: /Kembalikan ke Revisi \(PERLU_REVISI\)/i });
    expect(lolosBtn).toBeDisabled();
    expect(revisiBtn).not.toBeDisabled();
    modalView.unmount();

    // 3) AgencyGroupedView does not spuriously refetch on parent re-render with fresh filter object reference
    const agencyRerenderView = render(
      createElement(AgencyGroupedView, {
        filters: { q: 'andi', tahun_anggaran: '2026' },
        refreshTick: 0,
        exportingAgency: null,
        onSelectAgency: vi.fn(),
        onExportAgencyCsv: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(screen.getByText('Kementerian Keuangan')).toBeInTheDocument();
    });
    expect(agencyFetchCount).toBe(1);

    agencyRerenderView.rerender(
      createElement(AgencyGroupedView, {
        filters: { q: 'andi', tahun_anggaran: '2026' },
        refreshTick: 0,
        exportingAgency: 'Kementerian Keuangan',
        onSelectAgency: vi.fn(),
        onExportAgencyCsv: vi.fn(),
      }),
    );

    expect(agencyFetchCount).toBe(1);
    agencyRerenderView.unmount();
  });

  it('(g) NominasiFormModal resets confirmSoftDuplicate on identity field edit, and ModalDialog moves & restores focus', async () => {
    let checkDupCount = 0;
    let postConfirmValues: Array<string | null> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('/api/kategori')) return jsonResponse({ items: MOCK_KATEGORI }, 200);
      if (url.startsWith('/api/negara-mitra')) return jsonResponse({ items: MOCK_NEGARA }, 200);
      if (url === '/api/nominasi/check-duplicate' && init?.method === 'POST') {
        checkDupCount += 1;
        return jsonResponse(
          {
            has_soft_duplicate: true,
            hard_conflict: null,
            matches: [
              {
                id: '44444444-4444-4444-8444-444444444488',
                nomor_surat: 'B-OLD/2026',
                nama_peserta: 'Siti Aminah',
                nip_peserta_masked: '**************8888',
                instansi_pengusul: 'Kementerian Keuangan',
                tahun_anggaran: 2026,
                status_alur: 'TERDAFTAR',
                kategori_nama: MOCK_KATEGORI[0].nama_program,
              },
            ],
          },
          200,
        );
      }
      if (url === '/api/nominasi' && init?.method === 'POST') {
        const fd = init.body as FormData;
        postConfirmValues.push((fd.get('confirm_soft_duplicate') as string | null) ?? null);
        return jsonResponse(makeNominasi(), 201);
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    const formView = render(
      createElement(NominasiFormModal, {
        open: true,
        nominasiId: null,
        onClose: vi.fn(),
        onSuccess: vi.fn(),
      }),
    );

    await waitFor(() => {
      expect(screen.getByLabelText(/Kategori Beasiswa/i)).not.toBeDisabled();
    });

    fireEvent.change(screen.getByLabelText(/Nomor Surat Pengantar/i), {
      target: { value: 'B-SOFT-1/2026' },
    });
    fireEvent.change(screen.getByLabelText(/Tanggal Surat/i), {
      target: { value: '2026-05-15' },
    });
    fireEvent.change(screen.getByLabelText(/Tahun Anggaran/i), {
      target: { value: '2026' },
    });
    fireEvent.change(screen.getByLabelText(/Perihal Surat/i), {
      target: { value: 'Usulan Beasiswa' },
    });
    fireEvent.change(screen.getByLabelText(/Instansi Pengusul/i), {
      target: { value: 'Kementerian Keuangan' },
    });
    const namaInput = screen.getByLabelText(/Nama Peserta/i);
    fireEvent.change(namaInput, { target: { value: 'Siti Aminah' } });
    fireEvent.change(screen.getByLabelText(/NIP Peserta/i), {
      target: { value: '199105052020012099' },
    });
    fireEvent.change(screen.getByLabelText(/Jabatan Peserta/i), {
      target: { value: 'Analis' },
    });
    fireEvent.change(screen.getByLabelText(/Kategori Beasiswa/i), {
      target: { value: MOCK_KATEGORI[0].id },
    });
    fireEvent.change(screen.getByLabelText(/Negara Mitra/i), {
      target: { value: MOCK_NEGARA[0].id },
    });
    fireEvent.change(screen.getByLabelText(/Unggah PDF Nominasi/i), {
      target: {
        files: [new File(['%PDF-1.4\n%%EOF'], 'soft.pdf', { type: 'application/pdf' })],
      },
    });

    const submitBtn = screen.getByRole('button', { name: /Simpan Nominasi/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Peringatan Potensi Duplikat Lunak/i)).toBeInTheDocument();
    });

    const confirmBox = screen.getByRole('checkbox', { name: /confirm_soft_duplicate/i });
    fireEvent.click(confirmBox);
    expect(confirmBox).toBeChecked();

    // Editing namaPeserta invalidates confirmSoftDuplicate & clears stale softMatches warning
    fireEvent.change(namaInput, { target: { value: 'Siti Aminah Baru' } });
    await waitFor(() => {
      expect(screen.queryByText(/Peringatan Potensi Duplikat Lunak/i)).not.toBeInTheDocument();
    });

    // Re-submitting must stop at the soft-duplicate warning again rather than posting with stale override
    fireEvent.click(submitBtn);
    await waitFor(() => {
      expect(checkDupCount).toBe(2);
      expect(screen.getByText(/Peringatan Potensi Duplikat Lunak/i)).toBeInTheDocument();
    });
    expect(postConfirmValues).toHaveLength(0);
    formView.unmount();

    // ModalDialog focus placement & restoration
    function DialogHarness() {
      const [isOpen, setIsOpen] = useState(false);
      return createElement(
        'div',
        null,
        createElement(
          'button',
          { type: 'button', onClick: () => setIsOpen(true) },
          'Buka Dialog Uji',
        ),
        createElement(
          ModalDialog,
          {
            open: isOpen,
            onClose: () => setIsOpen(false),
            title: 'Dialog Uji Fokus',
          },
          createElement('p', null, 'Konten dialog'),
        ),
      );
    }

    render(createElement(DialogHarness));
    const triggerBtn = screen.getByRole('button', { name: /Buka Dialog Uji/i });
    triggerBtn.focus();
    expect(document.activeElement).toBe(triggerBtn);

    fireEvent.click(triggerBtn);
    const dialogEl = await screen.findByRole('dialog');
    expect(document.activeElement).toBe(dialogEl);

    fireEvent.click(screen.getByRole('button', { name: /Tutup dialog/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(triggerBtn);
  });
});
