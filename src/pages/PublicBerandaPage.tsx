import { ArrowRight, BookOpen, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  ENDORSEMENT_SIMULATION_LABEL,
  SCHOLARSHIP_CATEGORIES,
} from '@shared/constants';
import type { ScholarshipCategoryType } from '@shared/types';
import { PublicTrackerCard } from '@/components/PublicTrackerCard';
import { Card } from '@/components/ui/Primitives';
import { useOptionalAuth } from '@/context/AuthContext';

const WORKFLOW_STAGES = [
  {
    step: '01',
    title: 'Terdaftar (Registrasi Surat & PDF)',
    description:
      'Tim Verifikator mencatat surat pengantar K/L/Pemda beserta 1 bundel PDF resmi (maksimal 10 MB) dengan pencegahan duplikasi otomatis.',
  },
  {
    step: '02',
    title: 'Verifikasi Kelengkapan (5 Syarat)',
    description:
      'Pemeriksaan surat pengantar, SK/NIP ASN, LoA/undangan donor, sertifikat bahasa, dan surat izin/tugas belajar dengan siklus revisi in-place.',
  },
  {
    step: '03',
    title: 'Disposisi & Telaah Pimpinan',
    description:
      'Pimpinan Biro KTLN menunjuk analis penanggung jawab (PIC), memberi instruksi tindak lanjut, dan memantau status penyelesaian.',
  },
  {
    step: '04',
    title: 'Pengesahan Elektronik',
    description: `${ENDORSEMENT_SIMULATION_LABEL} dengan konfirmasi ulang kata sandi Pimpinan dan pencatatan digest SHA-256 pada log audit.`,
  },
] as const;

const CATEGORY_DESCRIPTIONS: Record<ScholarshipCategoryType, string> = {
  'Beasiswa Magister Bilateral':
    'Program pendidikan jenjang S2 luar negeri melalui skema kerja sama bilateral antar-pemerintah.',
  'Beasiswa Doktoral Bilateral':
    'Program pendidikan jenjang S3 luar negeri untuk peningkatan kapasitas riset dan kebijakan ASN.',
  'Beasiswa Multilateral':
    'Program beasiswa luar negeri yang dikelola bersama organisasi atau lembaga donor multilateral.',
  'Short Course & Pelatihan Teknis':
    'Pelatihan jangka pendek dan bimbingan teknis spesifik sektor dari mitra luar negeri.',
  'Fellowship & Riset Internasional':
    'Program pertukaran peneliti, visiting fellowship, dan kolaborasi kajian kebijakan internasional.',
  'Pelatihan Kepemimpinan Global':
    'Program penguatan kepemimpinan birokrasi dan tata kelola pemerintahan tingkat global.',
};

export function PublicBerandaPage() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;

  return (
    <div>
      <section className="ktln-hero-backdrop text-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-16">
          <div className="space-y-6 lg:col-span-6 lg:pt-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-200">
              Biro Kerja Sama Teknik Luar Negeri (Biro KTLN) - Kementerian Sekretariat Negara RI
            </p>
            <h1 className="font-heading text-3xl font-bold leading-tight text-white sm:text-4xl">
              Sistem Informasi Nominasi dan Verifikasi Beasiswa Luar Negeri
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-200">
              Portal administrasi terpusat untuk pencatatan nominasi beasiswa luar negeri ASN,
              verifikasi kelengkapan berkas, disposisi pimpinan, serta pelacakan progres baca-saja
              bagi instansi pengusul.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              {user ? (
                <Link
                  to="/app"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-300 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-200"
                >
                  <span>Buka Ruang Kerja Internal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/masuk"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-amber-300 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-200"
                >
                  <span>Masuk Petugas Biro KTLN</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <Link
                to="/tentang"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300/60 bg-slate-900/50 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
              >
                Tata Kelola & Alur Layanan
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <PublicTrackerCard variant="glass" />
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="font-heading text-2xl font-bold text-slate-900">
              Alur Pemrosesan Berkas 4 Tahap
            </h2>
            <p className="text-sm leading-relaxed text-slate-700">
              Setiap pengusulan dari Kementerian, Lembaga, atau Pemerintah Daerah diproses secara
              berurutan dengan jejak audit yang tercatat di server.
            </p>
          </div>

          <ol className="mt-8 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/50 lg:grid lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            {WORKFLOW_STAGES.map((item) => (
              <li key={item.step} className="flex flex-col justify-between gap-3 p-5">
                <div className="space-y-2">
                  <span className="inline-flex items-center rounded-md bg-[#1E3A5F] px-2.5 py-1 font-mono text-xs font-semibold text-white">
                    Tahap {item.step}
                  </span>
                  <h3 className="font-heading text-base font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-700">{item.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="bg-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-heading text-2xl font-bold text-slate-900">
                6 Skema Beasiswa & Pelatihan Luar Negeri ASN
              </h2>
              <p className="text-sm leading-relaxed text-slate-700">
                Ruang lingkup SINOBEL difokuskan pada enam skema pengembangan kapasitas sumber daya
                manusia aparatur di luar negeri melalui kemitraan bilateral dan multilateral.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <BookOpen className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
              <span>Domain murni Beasiswa & Pelatihan Teknis ASN</span>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {SCHOLARSHIP_CATEGORIES.map((category, index) => (
              <Card key={category} className="flex flex-col justify-between p-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#92400E]">
                      0{index + 1}
                    </span>
                    <CheckCircle2 className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
                  </div>
                  <h3 className="font-heading text-base font-bold text-slate-900">{category}</h3>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {CATEGORY_DESCRIPTIONS[category]}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8">
          <div className="space-y-2 lg:col-span-8">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1E3A5F]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              <span>Kepatuhan UU PDP No. 27 Tahun 2022 dan Tata Kelola SPBE</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-700">
              Pelacak publik mewajibkan kombinasi nomor surat pengantar dan 4 digit terakhir NIP
              tanpa daftar peserta terbuka, menyamarkan 14 digit awal NIP, serta memisahkan hak
              akses internal ke dalam tiga peran resmi tanpa pengalih peran instan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 lg:col-span-4 lg:justify-end">
            <Link
              to="/tentang"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            >
              <Lock className="h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
              <span>Rincian Tata Kelola Sistem</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
