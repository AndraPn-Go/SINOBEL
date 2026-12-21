import { GraduationCap, MapPin, Quote } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PublicAlumniDTO } from '@shared/types';
import { apiFetch } from '@/lib/api';

function getInitials(name: string): string {
  const cleaned = name
    .replace(/\b(Dr\.?|Prof\.?|Ir\.?|H\.?|Hj\.?)\s*/gi, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function FormalPimpinanAvatar() {
  return (
    <div className="relative flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#E3EF4F]/70 bg-gradient-to-br from-[#1F06AC] to-[#0F42C0] shadow-lg sm:h-32 sm:w-32">
      <svg
        viewBox="0 0 120 120"
        className="h-full w-full"
        role="img"
        aria-label="Avatar ilustrasi formal Pimpinan Biro KTLN"
      >
        <defs>
          <linearGradient id="suitGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#120B59" />
            <stop offset="100%" stopColor="#091140" />
          </linearGradient>
        </defs>
        <circle cx="60" cy="44" r="21" fill="#F1D4B8" />
        <path
          d="M40 42 C40 24, 80 24, 80 42 C78 32, 66 29, 60 29 C54 29, 42 32, 40 42 Z"
          fill="#1E293B"
        />
        <path d="M51 64 L60 76 L69 64 Z" fill="#FFFFFF" />
        <path d="M57 68 L63 68 L61.5 92 L60 98 L58.5 92 Z" fill="#E3EF4F" />
        <path
          d="M18 120 C18 90, 34 74, 51 70 L60 98 L69 70 C86 74, 102 90, 102 120 Z"
          fill="url(#suitGrad)"
        />
        <path d="M51 70 L44 86 L55 88 L60 98 Z" fill="#1E2A78" />
        <path d="M69 70 L76 86 L65 88 L60 98 Z" fill="#1E2A78" />
      </svg>
    </div>
  );
}

export function PublicAlumniSection() {
  const [alumni, setAlumni] = useState<PublicAlumniDTO[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void apiFetch<{ items: PublicAlumniDTO[] }>('/api/public/alumni')
      .then((res) => {
        if (!active) return;
        setAlumni(Array.isArray(res.items) ? res.items : []);
      })
      .catch(() => {
        if (!active) return;
        setAlumni([]);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="border-y border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl space-y-10 px-4 py-14 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#120B59] via-[#1F06AC] to-[#0F42C0] p-6 text-white shadow-[0_20px_48px_-16px_rgba(18,11,89,0.35)] sm:p-10">
          <div className="flex flex-col items-center gap-6 text-center md:flex-row md:items-center md:text-left">
            <FormalPimpinanAvatar />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-2 md:justify-start">
                <span className="inline-flex items-center rounded-full border border-[#E3EF4F]/50 bg-[#120B59]/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#E3EF4F]">
                  Sambutan Pimpinan Biro KTLN
                </span>
                <span className="inline-flex items-center rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white">
                  Avatar Ilustrasi Demo
                </span>
              </div>
              <p className="relative text-sm leading-relaxed text-slate-100 sm:text-base">
                <Quote
                  className="mr-2 inline h-4 w-4 -translate-y-0.5 text-[#E3EF4F]"
                  aria-hidden="true"
                />
                Pengembangan kapasitas ASN melalui beasiswa luar negeri bukan sekadar gelar
                akademik, melainkan investasi strategis untuk memperkuat tata kelola pelayanan
                publik Indonesia yang berdaya saing global.
              </p>
              <div className="pt-1">
                <p className="font-heading text-sm font-bold text-white">
                  Kepala Biro Kerja Sama Teknik Luar Negeri
                </p>
                <p className="text-xs text-slate-200">
                  Kementerian Sekretariat Negara Republik Indonesia
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#0F42C0]">
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
                <span>Rekam Jejak Penerima Beasiswa</span>
              </div>
              <h2 className="font-heading text-2xl font-bold text-slate-900">
                Alumni Penerima Beasiswa Luar Negeri
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-700">
                Profil ringkas ASN yang telah menuntaskan studi dan pelatihan teknis di berbagai
                negara mitra (data simulasi demo tanpa informasi NIP pribadi).
              </p>
            </div>
          </div>

          {!loaded ? (
            <p className="py-6 text-center text-sm text-slate-600">
              Memuat data alumni penerima beasiswa...
            </p>
          ) : alumni.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-6 py-8 text-center text-sm text-slate-600">
              Belum ada data alumni publik yang ditampilkan.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {alumni.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-5 transition-colors hover:border-[#5882E8]/60 hover:bg-[#EEF3FD]/45"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1F06AC] font-heading text-sm font-bold text-[#E3EF4F]"
                        aria-hidden="true"
                      >
                        {getInitials(item.nama_lengkap)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-heading text-sm font-bold text-slate-900">
                          {item.nama_lengkap}
                        </h3>
                        <p className="truncate text-xs text-slate-600">{item.instansi}</p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#0F42C0]/25 bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1F06AC]">
                        {item.tahun_lulus}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[#0F42C0]">
                        {item.kategori_nama ?? 'Program Beasiswa Luar Negeri'}
                      </p>
                      <p className="flex items-center gap-1.5 text-xs text-slate-700">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                        <span>
                          {item.kampus_lembaga}
                          {item.negara_nama ? `, ${item.negara_nama}` : ''}
                        </span>
                      </p>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-700">
                      {item.ringkasan_capaian}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
