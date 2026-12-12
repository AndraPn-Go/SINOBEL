import { CheckCircle2, Database, FileCheck2, HardDrive, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ENDORSEMENT_SIMULATION_LABEL } from '@shared/constants';
import { Alert, Badge, Card } from '@/components/ui/Primitives';
import { WORKFLOW_STAGES } from '@/lib/workflow';

interface HealthStatusDTO {
  ok: boolean;
  dbDriver: string;
  migrationVersion: string | null;
  uploadDirWritable: boolean;
}

function isHealthStatusDTO(value: unknown): value is HealthStatusDTO {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.ok === 'boolean' &&
    typeof candidate.dbDriver === 'string' &&
    (candidate.migrationVersion === null || typeof candidate.migrationVersion === 'string') &&
    typeof candidate.uploadDirWritable === 'boolean'
  );
}

const ROLE_GOVERNANCE = [
  {
    role: 'Administrator',
    authority:
      'Mengelola master kategori beasiswa, direktori negara mitra, akun pengguna internal, penghapusan lunak berkas non-terminal, serta memantau log audit.',
    restriction:
      'Tidak dapat mengeksekusi verifikasi kelengkapan dokumen maupun disposisi/pengesahan pimpinan.',
  },
  {
    role: 'Tim Verifikator / Staf Beasiswa',
    authority:
      'Mencatat nominasi dan unggahan PDF resmi, memeriksa 5 butir checklist kelengkapan, menetapkan status revisi atau terverifikasi, serta menindaklanjuti disposisi PIC.',
    restriction:
      'Tidak dapat menerbitkan disposisi pimpinan, mengesahkan Tahap 04, atau mengubah akun pengguna.',
  },
  {
    role: 'Pimpinan Biro KTLN',
    authority:
      'Menelaah berkas terverifikasi, menunjuk PIC dan memberi instruksi disposisi, menetapkan penolakan resmi, serta menerbitkan pengesahan Tahap 04 dengan konfirmasi ulang kata sandi.',
    restriction:
      'Tidak dapat mengubah master kategori/negara mitra atau memodifikasi checklist verifikator.',
  },
] as const;

export function TentangPage() {
  const [health, setHealth] = useState<HealthStatusDTO | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const response = await fetch('/api/health', {
        method: 'GET',
        credentials: 'include',
      });
      // /api/health returns 503 with valid HealthStatusDTO JSON when degraded.
      if (response.status === 200 || response.status === 503) {
        const parsed: unknown = await response.json();
        if (isHealthStatusDTO(parsed)) {
          setHealth(parsed);
          return;
        }
      }
      setHealth(null);
      setHealthError('Status layanan basis data lokal belum dapat dimuat.');
    } catch {
      setHealth(null);
      setHealthError('Status layanan basis data lokal belum dapat dimuat.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#92400E]">
            Biro Kerja Sama Teknik Luar Negeri - Kemensetneg RI
          </p>
          <h1 className="font-heading text-2xl font-bold text-slate-900 sm:text-3xl">
            Tentang SINOBEL dan Tata Kelola Biro KTLN
          </h1>
          <p className="text-sm leading-relaxed text-slate-700 sm:text-base">
            SINOBEL (Sistem Informasi Nominasi dan Verifikasi Beasiswa Luar Negeri) memusatkan
            pencatatan pengusulan beasiswa dan pelatihan teknis luar negeri ASN pada Subbagian IT
            Biro KTLN Kementerian Sekretariat Negara RI ke dalam arsitektur tiga lapis berbasis
            PostgreSQL yang beroperasi penuh secara lokal (offline).
          </p>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="p-6 lg:col-span-7">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-[#1E3A5F]" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-slate-900">
                Kepatuhan SPBE & UU PDP No. 27 Tahun 2022
              </h2>
            </div>

            <dl className="space-y-3 text-sm leading-relaxed text-slate-700">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <dt className="font-semibold text-slate-900">
                  Pelindungan Data Pribadi ASN (UU No. 27 Tahun 2022)
                </dt>
                <dd className="mt-1">
                  Pelacak publik menyamarkan 14 digit awal NIP menjadi pola **************XXXX,
                  menolak akses tanpa kombinasi tepat Nomor Surat Pengantar dan 4 digit akhir NIP,
                  serta tidak menyediakan daftar peserta publik maupun unduhan PDF lampiran.
                </dd>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <dt className="font-semibold text-slate-900">
                  Tata Kelola SPBE & Jejak Audit Append-Only
                </dt>
                <dd className="mt-1">
                  Setiap peristiwa autentikasi, perubahan status verifikasi, disposisi, blokir
                  duplikasi, hingga ekspor CSV dicatat ke tabel log_aktivitas yang dilindungi
                  trigger basis data agar tidak dapat diubah atau dihapus.
                </dd>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <dt className="font-semibold text-slate-900">
                  Batasan Tahap 04 ({ENDORSEMENT_SIMULATION_LABEL})
                </dt>
                <dd className="mt-1">
                  Pada lingkungan demonstrasi lokal, pengesahan elektronik Tahap 04 dijalankan
                  melalui adapter simulasi SHA-256 lokal khusus Pimpinan Biro KTLN sebagai model
                  pra-integrasi BSrE-BSSN.
                </dd>
              </div>
            </dl>
          </div>
        </Card>

        <Card className="p-6 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <Database className="h-5 w-5 text-[#1E3A5F]" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-slate-900">
                Status Infrastruktur Offline
              </h2>
            </div>
            <p className="text-sm text-slate-700">
              Pemeriksaan langsung kesiapan adaptor basis data lokal (PostgreSQL atau PGlite) dan
              direktori penyimpanan berkas PDF.
            </p>

            {healthLoading ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                Memeriksa status layanan lokal...
              </div>
            ) : null}

            {!healthLoading && healthError ? (
              <Alert
                variant="error"
                title="Pemeriksaan Kesehatan Layanan Gagal"
                onRetry={() => void loadHealth()}
                retryLabel="Periksa Ulang"
              >
                {healthError}
              </Alert>
            ) : null}

            {!healthLoading && health ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <span className="text-sm font-medium text-slate-700">Status Sistem</span>
                  <Badge tone={health.ok ? 'success' : 'warning'}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{health.ok ? 'Sehat (Siap Operasi)' : 'Perlu Perhatian'}</span>
                  </Badge>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <Database className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>Driver Basis Data</span>
                  </span>
                  <span className="font-mono text-sm font-semibold text-slate-900">
                    {health.dbDriver}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <FileCheck2 className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>Versi Migrasi Skema</span>
                  </span>
                  <span className="font-mono text-sm font-semibold text-slate-900">
                    {health.migrationVersion ?? 'Belum Termigrasi'}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <HardDrive className="h-4 w-4 text-slate-600" aria-hidden="true" />
                    <span>Direktori PDF Lokal</span>
                  </span>
                  <Badge tone={health.uploadDirWritable ? 'success' : 'danger'}>
                    {health.uploadDirWritable ? 'Siap Tulis' : 'Tidak Dapat Menulis'}
                  </Badge>
                </div>
              </div>
            ) : null}
          </div>
        </Card>
      </section>

      <section>
        <Card className="p-6">
          <div className="max-w-2xl space-y-1.5">
            <h2 className="font-heading text-lg font-bold text-slate-900">
              Alur Pemrosesan Berkas 4 Tahap
            </h2>
            <p className="text-sm text-slate-700">
              Tahapan berurutan pengusulan beasiswa luar negeri ASN dari registrasi surat hingga
              pengesahan akhir.
            </p>
          </div>

          <ol className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {WORKFLOW_STAGES.map((item) => (
              <li
                key={item.step}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <span className="inline-flex items-center rounded-md bg-[#1E3A5F] px-2.5 py-1 font-mono text-xs font-semibold text-white">
                  Tahap {item.step}
                </span>
                <h3 className="font-heading mt-2.5 text-sm font-bold text-slate-900">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {item.description}
                </p>
              </li>
            ))}
          </ol>
        </Card>
      </section>

      <section>
        <Card className="p-6">
          <h2 className="font-heading text-lg font-bold text-slate-900">
            Pemisahan Wewenang 3 Peran Internal (Separation of Duties)
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            Setiap peran hanya dapat menjalankan fungsi sesuai mandatnya pada alur 4 tahap.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            {ROLE_GOVERNANCE.map((item) => (
              <div
                key={item.role}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="space-y-2">
                  <h3 className="font-heading text-base font-bold text-[#1E3A5F]">{item.role}</h3>
                  <p className="text-sm leading-relaxed text-slate-800">{item.authority}</p>
                </div>
                <p className="mt-3 border-t border-slate-200 pt-2.5 text-xs leading-relaxed text-slate-700">
                  Batasan: {item.restriction}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </div>
  );
}
