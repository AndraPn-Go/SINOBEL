import { ArrowRight, BookOpen, Lock, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ScholarshipCategoryType } from '@shared/types';
import kemensetnegHero from '@/assets/kemensetneg-hero.jpg';
import { PublicTrackerCard } from '@/components/PublicTrackerCard';
import { ScholarshipRoadmap } from '@/components/ScholarshipRoadmap';
import { WorkflowCardStack } from '@/components/WorkflowCardStack';
import { useOptionalAuth } from '@/context/AuthContext';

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
      <div className="bg-slate-50 px-4 pb-10 pt-2 sm:px-6 lg:px-8">
        <section className="ktln-hero-backdrop relative mx-auto max-w-7xl overflow-hidden rounded-3xl text-white shadow-[0_24px_50px_-16px_rgba(31,6,172,0.28)]">
        <img
          src={kemensetnegHero}
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-[0.22] grayscale mix-blend-luminosity"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(18,11,89,0.56)_0%,rgba(18,11,89,0.22)_68%,transparent_100%)]"
        />
        <div className="relative z-10 mx-auto flex min-h-[62vh] max-w-4xl flex-col items-center justify-center px-4 py-16 text-center sm:px-6 sm:py-24 lg:px-8 lg:py-28">
          <div className="space-y-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E3EF4F]">
              Biro Kerja Sama Teknik Luar Negeri (Biro KTLN) - Kementerian Sekretariat Negara RI
            </p>
            <h1 className="font-heading text-3xl font-bold leading-tight text-white sm:text-5xl">
              NOMINASI DAN VERIFIKASI BEASISWA LUAR NEGERI
            </h1>
            <p className="mx-auto max-w-2xl text-base leading-relaxed text-slate-100 sm:text-lg">
              Portal administrasi terpusat untuk pencatatan nominasi beasiswa luar negeri ASN,
              verifikasi kelengkapan berkas, disposisi pimpinan, serta pelacakan progres baca-saja
              bagi instansi pengusul.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {user ? (
                <Link
                  to="/app"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#E3EF4F] px-6 py-2.5 text-sm font-semibold text-[#0F172A] shadow-md shadow-[#120B59]/30 transition-colors hover:bg-[#D7E535]"
                >
                  <span>Buka Ruang Kerja Internal</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/masuk"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#E3EF4F] px-6 py-2.5 text-sm font-semibold text-[#0F172A] shadow-md shadow-[#120B59]/30 transition-colors hover:bg-[#D7E535]"
                >
                  <span>Masuk Petugas Biro KTLN</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <Link
                to="/tentang"
                className="inline-flex min-h-[44px] items-center rounded-full border border-[#5882E8]/60 bg-[#120B59]/55 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:border-[#E3EF4F]/70 hover:bg-[#1F06AC]/80"
              >
                Tata Kelola & Alur Layanan
              </Link>
            </div>
          </div>
        </div>
        </section>
      </div>

      <section
        id="lacak-progres"
        className="border-b border-slate-200 bg-slate-50 pb-14 pt-6 sm:pb-16"
      >
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <PublicTrackerCard variant="glass" />
        </div>
      </section>

      <section className="overflow-hidden border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl space-y-2 text-center">
            <h2 className="font-heading text-2xl font-bold text-slate-900">
              Alur Pemrosesan Berkas 4 Tahap
            </h2>
            <p className="text-sm leading-relaxed text-slate-700">
              Setiap pengusulan dari Kementerian, Lembaga, atau Pemerintah Daerah diproses secara
              berurutan dengan jejak audit yang tercatat di server.
            </p>
          </div>

          <WorkflowCardStack />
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
              <BookOpen className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
              <span>Domain murni Beasiswa & Pelatihan Teknis ASN</span>
            </div>
          </div>

          <ScholarshipRoadmap descriptions={CATEGORY_DESCRIPTIONS} />
        </div>
      </section>

      <section className="bg-slate-50 pb-14 pt-2">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-5 rounded-2xl border border-[#5882E8]/35 bg-white p-6 shadow-[0_12px_30px_-14px_rgba(31,6,172,0.12)] sm:flex-row sm:items-center sm:px-8">
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FD] text-[#0F42C0]">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 className="font-heading text-sm font-bold text-slate-900 sm:text-base">
                  Kepatuhan UU PDP No. 27 Tahun 2022 & Tata Kelola SPBE
                </h2>
                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                  Penyamaran NIP 14 digit, pelacakan baca-saja terproteksi, dan pemisahan wewenang 3 peran resmi.
                </p>
              </div>
            </div>

            <Link
              to="/tentang"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-900 transition-colors hover:border-[#5882E8] hover:bg-[#EEF3FD] hover:text-[#1F06AC]"
            >
              <Lock className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
              <span>Tata Kelola Sistem</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
