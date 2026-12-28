// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlumniDTO, AuthUserDTO, NotificationDTO, PesertaOverviewDTO, PublicAlumniDTO } from '@shared/types';
import { NotificationBell, emitNotificationsUpdated } from '../../src/components/NotificationBell';
import { PublicAlumniSection } from '../../src/components/PublicAlumniSection';
import { AuthProvider } from '../../src/context/AuthContext';
import { AlumniPage } from '../../src/pages/AlumniPage';
import { PesertaDashboardPage } from '../../src/pages/PesertaDashboardPage';
import { PesertaNotifikasiPage } from '../../src/pages/PesertaNotifikasiPage';
import { PesertaOpsiBeasiswaPage } from '../../src/pages/PesertaOpsiBeasiswaPage';
import { PesertaTrackingPage } from '../../src/pages/PesertaTrackingPage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderWithRouter(ui: ReturnType<typeof createElement>, withAuth = false) {
  const inner = withAuth ? createElement(AuthProvider, null, ui) : ui;
  return render(
    createElement(
      MemoryRouter,
      { future: { v7_startTransition: true, v7_relativeSplatPath: true } },
      inner,
    ),
  );
}

const MOCK_VERIF: AuthUserDTO = {
  id: '11111111-1111-4111-8111-111111111102',
  username: 'verifikator1',
  role: 'VERIFIKATOR',
  role_name: 'Tim Verifikator / Staf Beasiswa',
  full_name: 'Siti Rahmawati',
  nip_petugas_masked: '**************2002',
  jabatan: 'Analis KTLN',
  is_active: true,
};

const MOCK_PESERTA: AuthUserDTO = {
  id: '11111111-1111-4111-8111-111111111199',
  username: 'peserta@kemenkeu.go.id',
  email: 'peserta@kemenkeu.go.id',
  role: 'PESERTA',
  role_name: 'Peserta / ASN Pengusul',
  full_name: 'Siti Peserta',
  nip_petugas_masked: '**************1009',
  jabatan: 'Kementerian Keuangan',
  is_active: true,
};

const MOCK_ALUMNI: AlumniDTO[] = [
  {
    id: '55555555-5555-4555-8555-555555555501',
    nama_lengkap: 'Dr. Raka Mahendra',
    instansi: 'Kemensetneg RI',
    kategori_id: null,
    kategori_nama: 'Beasiswa Doktoral Bilateral',
    kategori_jenis: 'Beasiswa Doktoral Bilateral',
    negara_mitra_id: null,
    negara_nama: 'Jerman',
    kampus_lembaga: 'TU Munich',
    tahun_lulus: 2025,
    ringkasan_capaian: 'Riset transformasi SPBE.',
    tampil_publik: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  },
];

describe('New Pages & Optimization UI Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('AlumniPage preserves full filterOptions dropdowns when filtered and debounces search input', async () => {
    const alumniCalls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/auth/me') return jsonResponse(MOCK_VERIF);
        if (url.startsWith('/api/kategori')) return jsonResponse({ items: [] });
        if (url.startsWith('/api/negara-mitra')) return jsonResponse({ items: [] });
        if (url.startsWith('/api/alumni')) {
          alumniCalls.push(url);
          return jsonResponse({
            items: MOCK_ALUMNI,
            filterOptions: {
              years: [2026, 2025, 2024],
              instansi: ['Kementerian Keuangan', 'Kemensetneg RI'],
            },
          });
        }
        return jsonResponse({}, 404);
      }),
    );

    renderWithRouter(createElement(AlumniPage), true);
    await waitFor(() => {
      expect(screen.getByText('Dr. Raka Mahendra')).toBeInTheDocument();
    });

    const yearSelect = screen.getByLabelText(/Tahun Lulus/i) as HTMLSelectElement;
    expect(Array.from(yearSelect.options).map((o) => o.value)).toEqual(['', '2026', '2025', '2024']);

    // Filter by 2025 -> other years remain selectable
    fireEvent.change(yearSelect, { target: { value: '2025' } });
    await waitFor(() => {
      expect(alumniCalls.some((u) => u.includes('tahun_lulus=2025'))).toBe(true);
    });
    expect(Array.from(yearSelect.options).map((o) => o.value)).toEqual(['', '2026', '2025', '2024']);

    // Typing fast only fires once after debounce
    const beforeSearch = alumniCalls.length;
    const searchInput = screen.getByLabelText(/Cari Alumni/i);
    fireEvent.change(searchInput, { target: { value: 'Ra' } });
    fireEvent.change(searchInput, { target: { value: 'Raka' } });
    expect(alumniCalls.length).toBe(beforeSearch);

    await waitFor(
      () => {
        expect(alumniCalls.some((u) => u.includes('q=Raka'))).toBe(true);
      },
      { timeout: 1500 },
    );
    expect(alumniCalls.some((u) => u.includes('q=Ra&') || u.endsWith('q=Ra'))).toBe(false);
  });

  it('NotificationBell syncs unread badge immediately when notifications-updated event fires', async () => {
    const items: NotificationDTO[] = [
      {
        id: 'n-1',
        user_id: MOCK_PESERTA.id,
        title: 'Berkas Terverifikasi',
        message: 'Berkas Anda lulus verifikasi.',
        category: 'VERIFIKASI',
        link_path: '/peserta/tracking',
        is_read: false,
        read_at: null,
        created_at: '2026-12-21T09:00:00.000Z',
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ items, unreadCount: 2 })),
    );

    renderWithRouter(createElement(NotificationBell, { viewAllPath: '/peserta/notifikasi' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /2 belum dibaca/i })).toBeInTheDocument();
    });

    emitNotificationsUpdated(0);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Notifikasi$/i })).toBeInTheDocument();
    });
  });

  it('PesertaDashboardPage renders overview cards and announcements cleanly', async () => {
    const overview: PesertaOverviewDTO = {
      tahun_anggaran: 2026,
      profile_complete: true,
      unread_notifications: 1,
      active_application: null,
      announcements: [
        {
          id: 'ann-1',
          tag: 'Ketentuan',
          title: 'Kebijakan 1 Kategori Beasiswa',
          body: 'Setiap peserta hanya boleh memilih 1 kategori.',
          dateLabel: 'Tahun Anggaran 2026',
        },
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/auth/me') return jsonResponse(MOCK_PESERTA);
        if (url === '/api/peserta/overview') return jsonResponse(overview);
        return jsonResponse({}, 404);
      }),
    );

    renderWithRouter(createElement(PesertaDashboardPage), true);
    await waitFor(() => {
      expect(screen.getByText(/Kebijakan 1 Kategori Beasiswa/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/1 Belum Dibaca/i)).toBeInTheDocument();
  });

  it('PesertaOpsiBeasiswaPage locks all categories when participant has DITOLAK application in current year', async () => {
    const overview: PesertaOverviewDTO = {
      tahun_anggaran: 2026,
      profile_complete: true,
      unread_notifications: 0,
      active_application: {
        id: 'app-1',
        nomor_surat: 'B-99/2026',
        kategori_id: 'kat-1',
        kategori_nama: 'Beasiswa Magister Bilateral',
        kategori_jenis: 'Beasiswa Magister Bilateral',
        negara_nama: 'Jepang',
        status_alur: 'DITOLAK',
        disposisi_status: 'BELUM',
        locked_for_year: true,
        updated_at: '2026-12-21T09:00:00.000Z',
      },
      announcements: [],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/auth/me') return jsonResponse(MOCK_PESERTA);
        if (url === '/api/peserta/overview') return jsonResponse(overview);
        if (url === '/api/peserta/catalog') {
          return jsonResponse({
            categories: [
              {
                id: 'kat-1',
                kode_kategori: 'KAT-01',
                nama_program: 'Beasiswa Magister Bilateral',
                jenis_dokumen: 'Beasiswa Magister Bilateral',
                kuota_tahunan: 30,
                deskripsi: 'Program S2.',
              },
              {
                id: 'kat-2',
                kode_kategori: 'KAT-02',
                nama_program: 'Beasiswa Doktoral Bilateral',
                jenis_dokumen: 'Beasiswa Doktoral Bilateral',
                kuota_tahunan: 15,
                deskripsi: 'Program S3.',
              },
            ],
            countries: [],
          });
        }
        return jsonResponse({}, 404);
      }),
    );

    renderWithRouter(createElement(PesertaOpsiBeasiswaPage), true);
    await waitFor(() => {
      expect(screen.getByText(/Terkunci \(Status: DITOLAK\)/i)).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Terkunci untuk TA 2026/i })).toBeDisabled();
  });

  it('PesertaTrackingPage displays revision alert and PDF upload control when status is PERLU_REVISI', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/peserta/pengajuan') {
          return jsonResponse({
            items: [
              {
                id: 'sub-1',
                nomor_surat: 'B-55/2026',
                tanggal_surat: '2026-02-01',
                tahun_anggaran: 2026,
                perihal: 'Pengajuan S2',
                instansi_pengusul: 'Kemenkeu',
                nama_peserta: 'Siti Peserta',
                nip_peserta_masked: '**************1009',
                kategori_id: 'kat-1',
                kategori_nama: 'Beasiswa Magister Bilateral',
                kategori_jenis: 'Beasiswa Magister Bilateral',
                negara_mitra_id: 'neg-1',
                negara_nama: 'Jepang',
                pdf_original_name: 'awal.pdf',
                pdf_version: 1,
                status_alur: 'PERLU_REVISI',
                disposisi_status: 'BELUM',
                currentStage: 2,
                isTerminal: false,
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
                    status: 'revision',
                    description: 'Perlu Revisi: Unggah ulang LoA yang jelas.',
                  },
                  {
                    stage: 3,
                    code: 'DISPOSISI',
                    label: '03 Disposisi Pimpinan',
                    status: 'pending',
                    description: 'Menunggu penyelesaian revisi verifikasi.',
                  },
                  {
                    stage: 4,
                    code: 'PENGESAHAN',
                    label: '04 Pengesahan Akhir',
                    status: 'pending',
                    description: 'Menunggu penerbitan pengesahan akhir.',
                  },
                ],
                catatan_revisi_publik: 'Unggah ulang LoA yang jelas.',
                alasan_terminal: null,
                pengesahan_nomor: null,
                pengesahan_digest_prefix: null,
                pengesahan_label: null,
                endorsed_at: null,
                data_tambahan_json: { universitas_tujuan: 'University of Tokyo' },
                updated_at: '2026-12-21T09:00:00.000Z',
              },
            ],
          });
        }
        return jsonResponse({}, 404);
      }),
    );

    renderWithRouter(createElement(PesertaTrackingPage));
    await waitFor(() => {
      expect(screen.getAllByText(/Unggah ulang LoA yang jelas\./i).length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Tahap 01')).toBeInTheDocument();
    expect(screen.getByText('Registrasi Surat')).toBeInTheDocument();
    expect(screen.getByText('Verifikasi KTLN')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kirim PDF Revisi/i })).toBeInTheDocument();
  });

  it('PesertaNotifikasiPage marks all read and emits sync notification event', async () => {
    const spy = vi.fn();
    window.addEventListener('sinobel:notifications-updated', spy);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === '/api/notifikasi/read-all') return jsonResponse({ ok: true });
        return jsonResponse({
          items: [
            {
              id: 'n-1',
              user_id: MOCK_PESERTA.id,
              title: 'Pengajuan Diterima',
              message: 'Berkas masuk antrean.',
              category: 'PENGAJUAN',
              link_path: '/peserta/tracking',
              is_read: false,
              read_at: null,
              created_at: '2026-12-21T09:00:00.000Z',
            },
          ],
          unreadCount: 1,
        });
      }),
    );

    renderWithRouter(createElement(PesertaNotifikasiPage));
    await waitFor(() => {
      expect(screen.getByText('Pengajuan Diterima')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Tandai Semua Dibaca/i }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    window.removeEventListener('sinobel:notifications-updated', spy);
  });

  it('PublicAlumniSection renders formal Pimpinan demo avatar and alumni cards without NIP', async () => {
    const alumni: PublicAlumniDTO[] = [
      {
        id: 'pub-1',
        nama_lengkap: 'Dr. Raka Mahendra (Data Simulasi)',
        instansi: 'Kemensetneg RI',
        kategori_nama: 'Beasiswa Doktoral Bilateral',
        negara_nama: 'Jerman',
        kampus_lembaga: 'Technical University of Munich',
        tahun_lulus: 2025,
        ringkasan_capaian: 'Riset transformasi layanan publik.',
      },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ items: alumni })),
    );

    render(createElement(PublicAlumniSection));
    await waitFor(() => {
      expect(screen.getByText(/Dr\. Raka Mahendra/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Avatar Ilustrasi Demo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Avatar ilustrasi formal Pimpinan Biro KTLN/i)).toBeInTheDocument();
  });
});
