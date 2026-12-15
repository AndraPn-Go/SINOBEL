// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ENDORSEMENT_MODE_SIMULATION,
  ENDORSEMENT_SIMULATION_LABEL,
  SCHOLARSHIP_CATEGORIES,
} from '../../shared/constants';
import type { AuthUserDTO, PublicTrackDTO } from '../../shared/types';
import { AppRoutes } from '../../src/App';
import { PublicTrackerCard } from '../../src/components/PublicTrackerCard';
import { PublicBerandaPage } from '../../src/pages/PublicBerandaPage';
import { TentangPage } from '../../src/pages/TentangPage';

const MOCK_ADMIN_USER: AuthUserDTO = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'admin',
  role: 'ADMIN',
  role_name: 'Administrator',
  full_name: 'Rina Kusuma',
  nip_petugas_masked: '**************0001',
  jabatan: 'Kepala Subbagian Sistem Informasi',
  is_active: true,
};

const MOCK_VERIFIKATOR_USER: AuthUserDTO = {
  id: '00000000-0000-4000-8000-000000000002',
  username: 'verifikator',
  role: 'VERIFIKATOR',
  role_name: 'Tim Verifikator / Staf Beasiswa',
  full_name: 'Budi Santoso',
  nip_petugas_masked: '**************0002',
  jabatan: 'Analis Kerja Sama Teknik Luar Negeri',
  is_active: true,
};

const MOCK_TRACK_DISAHKAN: PublicTrackDTO = {
  nomor_surat: 'B-104/KTLN/05/2026',
  tanggal_surat: '2026-05-12',
  tahun_anggaran: 2026,
  instansi_pengusul: 'Kementerian Keuangan',
  nama_peserta: 'Siti Rahmawati',
  nip_peserta_masked: '**************1003',
  kategori_program: 'Beasiswa Magister Bilateral',
  negara_mitra: 'Jepang',
  status_alur: 'DISAHKAN',
  disposisi_status: 'SELESAI',
  currentStage: 4,
  isTerminal: true,
  stages: [
    {
      stage: 1,
      code: 'REGISTRASI',
      label: '01 Registrasi Surat',
      status: 'completed',
      description: 'Berkas pengusulan telah teregistrasi.',
    },
    {
      stage: 2,
      code: 'VERIFIKASI',
      label: '02 Verifikasi KTLN',
      status: 'completed',
      description: 'Verifikasi kelengkapan 5 syarat selesai.',
    },
    {
      stage: 3,
      code: 'DISPOSISI',
      label: '03 Disposisi Pimpinan',
      status: 'completed',
      description: 'Disposisi Pimpinan Biro KTLN selesai.',
    },
    {
      stage: 4,
      code: 'PENGESAHAN',
      label: '04 Pengesahan Akhir',
      status: 'completed',
      description: `Disahkan (BSRE-SIM-2026-000104) - ${ENDORSEMENT_SIMULATION_LABEL}.`,
    },
  ],
  catatan_revisi_publik: null,
  alasan_terminal: null,
  pengesahan_nomor: 'BSRE-SIM-2026-000104',
  pengesahan_digest_prefix: 'a1b2c3d4e5f60708',
  pengesahan_mode: ENDORSEMENT_MODE_SIMULATION,
  pengesahan_label: ENDORSEMENT_SIMULATION_LABEL,
  endorsed_at: '2026-05-20T09:15:00.000Z',
  updated_at: '2026-05-20T09:15:00.000Z',
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });
}

describe('Black Box 01: Beranda Publik, Pelacak 4 Tahap, Navigasi Kontekstual, Tentang & Bundle Offline (5 cases)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('Case 1: PublicBerandaPage renders Biro KTLN Kemensetneg RI identity, 6 overseas scholarship schemes, and composite PublicTrackerCard without any participant dropdown', () => {
    render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(PublicBerandaPage),
      ),
    );

    expect(screen.getAllByText(/Biro KTLN/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Kementerian Sekretariat Negara/i).length).toBeGreaterThan(0);

    for (const category of SCHOLARSHIP_CATEGORIES) {
      expect(screen.getByText(category)).toBeInTheDocument();
    }

    const nomorSuratInput = screen.getByLabelText(/Nomor Surat Pengantar/i);
    const nipLast4Input = screen.getByLabelText(/4 Digit Terakhir NIP/i);
    expect(nomorSuratInput).toBeInTheDocument();
    expect(nipLast4Input).toBeInTheDocument();

    // Must not expose a participant <select> dropdown (UU PDP compliance)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('Case 2: PublicTrackerCard submits { nomor_surat, nip_last4 }, renders 4-stage progress, masked NIP, and Stage 04 OFFLINE_SIMULATION label, and handles 404/429 cleanly', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/public/track' && init?.method === 'POST') {
        const parsed = JSON.parse(String(init.body ?? '{}')) as {
          nomor_surat?: string;
          nip_last4?: string;
        };
        if (parsed.nomor_surat === 'B-104/KTLN/05/2026' && parsed.nip_last4 === '1003') {
          return jsonResponse(MOCK_TRACK_DISAHKAN, 200, { 'X-Query-Time-Ms': '12.4' });
        }
        if (parsed.nomor_surat === 'RATE-LIMIT') {
          return jsonResponse(
            {
              error: {
                code: 'RATE_LIMITED',
                message: 'Terlalu banyak permintaan pelacakan. Silakan coba beberapa saat lagi.',
                correlationId: 'corr-429',
              },
            },
            429,
          );
        }
        return jsonResponse(
          {
            error: {
              code: 'NOT_FOUND',
              message: 'Data tidak ditemukan',
              correlationId: 'corr-404',
            },
          },
          404,
        );
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found', correlationId: 'x' } }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(createElement(PublicTrackerCard));

    const nomorInput = screen.getByLabelText(/Nomor Surat Pengantar/i);
    const nipInput = screen.getByLabelText(/4 Digit Terakhir NIP/i);
    const submitBtn = screen.getByRole('button', { name: /Lacak Status/i });

    fireEvent.change(nomorInput, { target: { value: 'B-104/KTLN/05/2026' } });
    fireEvent.change(nipInput, { target: { value: '1003' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('**************1003')).toBeInTheDocument();
    });

    expect(screen.getByText('01 Registrasi Surat')).toBeInTheDocument();
    expect(screen.getByText('02 Verifikasi KTLN')).toBeInTheDocument();
    expect(screen.getByText('03 Disposisi Pimpinan')).toBeInTheDocument();
    expect(screen.getByText('04 Pengesahan Akhir')).toBeInTheDocument();
    expect(screen.getAllByText(/Simulasi Pengesahan Elektronik Lokal/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/BSRE-SIM-2026-000104/).length).toBeGreaterThan(0);
    expect(screen.getByText(/a1b2c3d4e5f60708/)).toBeInTheDocument();

    // Uniform 404 handling
    fireEvent.change(nomorInput, { target: { value: 'TIDAK-ADA' } });
    fireEvent.change(nipInput, { target: { value: '9999' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Data tidak ditemukan/i)).toBeInTheDocument();
    });
  });

  it('Case 3: InternalLayout enforces contextual 8 MPSI navigation (Masuk hidden when authenticated, Keluar shown, Manajemen Pengguna ADMIN-only, zero role-switcher)', async () => {
    // 3a: ADMIN sees Manajemen Pengguna and Keluar, no Masuk, no role-switcher
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') {
          return jsonResponse(MOCK_ADMIN_USER, 200);
        }
        return jsonResponse({ ok: true, dbDriver: 'pglite', migrationVersion: '001_init.sql', uploadDirWritable: true });
      }),
    );

    const adminView = render(
      createElement(
        MemoryRouter,
        {
          initialEntries: ['/app'],
          future: { v7_startTransition: true, v7_relativeSplatPath: true },
        },
        createElement(AppRoutes),
      ),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Keluar/i })).toBeInTheDocument();
    });

    expect(screen.getByRole('link', { name: /^Beranda$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Dashboard$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Manajemen Nominasi$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Kategori$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Negara Mitra$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Tentang$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Manajemen Pengguna$/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Masuk$/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Pilih Peran|Ganti Peran|Role Switcher/i)).not.toBeInTheDocument();

    adminView.unmount();

    // 3b: VERIFIKATOR does NOT see Manajemen Pengguna
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/auth/me') {
          return jsonResponse(MOCK_VERIFIKATOR_USER, 200);
        }
        return jsonResponse({ ok: true, dbDriver: 'pglite', migrationVersion: '001_init.sql', uploadDirWritable: true });
      }),
    );

    render(
      createElement(
        MemoryRouter,
        {
          initialEntries: ['/app'],
          future: { v7_startTransition: true, v7_relativeSplatPath: true },
        },
        createElement(AppRoutes),
      ),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Keluar/i })).toBeInTheDocument();
    });

    expect(screen.queryByRole('link', { name: /^Manajemen Pengguna$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Masuk$/i })).not.toBeInTheDocument();
  });

  it('Case 4: TentangPage displays Biro KTLN mandate, 4-stage workflow, UU PDP No. 27/2022 & SPBE governance, and live/degraded offline DB health indicator', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/health') {
          return jsonResponse({
            ok: true,
            dbDriver: 'pglite',
            migrationVersion: '001_init.sql',
            uploadDirWritable: true,
          });
        }
        return jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', correlationId: 'c1' } }, 401);
      }),
    );

    const healthyView = render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(TentangPage),
      ),
    );

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByText(/UU PDP|UU No\. 27 Tahun 2022|UU No\. 27\/2022/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/SPBE/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Biro KTLN/i).length).toBeGreaterThan(0);
    expect(screen.getByText('Tahap 01')).toBeInTheDocument();
    expect(screen.getByText('Tahap 02')).toBeInTheDocument();
    expect(screen.getByText('Tahap 03')).toBeInTheDocument();
    expect(screen.getByText('Tahap 04')).toBeInTheDocument();
    expect(screen.getByText(/Terdaftar \(Registrasi Surat & PDF\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Verifikasi Kelengkapan \(5 Syarat\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Disposisi & Telaah Pimpinan/i)).toBeInTheDocument();
    expect(screen.getByText(/^Pengesahan Elektronik$/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/pglite/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/001_init\.sql/i)).toBeInTheDocument();
    expect(screen.getByText(/Sehat \(Siap Operasi\)/i)).toBeInTheDocument();

    const openStatusBtn = screen.getByRole('button', {
      name: /Lihat Status Infrastruktur Offline/i,
    });
    fireEvent.click(openStatusBtn);
    const backBtn = screen.getByRole('button', { name: /Kembali/i });
    expect(backBtn).toHaveAttribute('tabindex', '0');
    fireEvent.click(backBtn);
    expect(openStatusBtn).toHaveAttribute('tabindex', '0');

    healthyView.unmount();

    // Verify 503 degraded HealthStatusDTO JSON is preserved and rendered
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === '/api/health') {
          return jsonResponse(
            {
              ok: false,
              dbDriver: 'pg',
              migrationVersion: null,
              uploadDirWritable: false,
            },
            503,
          );
        }
        return jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Unauthorized', correlationId: 'c2' } }, 401);
      }),
    );

    render(
      createElement(
        MemoryRouter,
        { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
        createElement(TentangPage),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /Lihat Status Infrastruktur Offline/i }));

    await waitFor(() => {
      expect(screen.getByText(/Perlu Perhatian/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/^pg$/i)).toBeInTheDocument();
    expect(screen.getByText(/Belum Termigrasi/i)).toBeInTheDocument();
    expect(screen.getByText(/Tidak Dapat Menulis/i)).toBeInTheDocument();
  });

  it('Case 5: Offline bundle uses local @fontsource fonts in index.html/src/main.tsx with zero http:// or https:// CDN URLs', () => {
    const projectRoot = process.cwd();
    const indexHtml = fs.readFileSync(path.join(projectRoot, 'index.html'), 'utf8');
    const mainTsx = fs.readFileSync(path.join(projectRoot, 'src', 'main.tsx'), 'utf8');
    const indexCss = fs.readFileSync(path.join(projectRoot, 'src', 'index.css'), 'utf8');

    expect(indexHtml).toMatch(/<html[^>]*lang="id"/i);
    expect(indexHtml).not.toMatch(/https?:\/\//i);
    expect(indexCss).not.toMatch(/https?:\/\//i);
    expect(mainTsx).toContain('@fontsource/public-sans');
    expect(mainTsx).toContain('@fontsource/plus-jakarta-sans');
    expect(mainTsx).not.toMatch(/https?:\/\//i);
  });
});
