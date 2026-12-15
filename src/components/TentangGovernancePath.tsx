import {
  Ban,
  CheckCircle2,
  ClipboardList,
  Compass,
  FileCheck2,
  Lock,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ENDORSEMENT_SIMULATION_LABEL } from '@shared/constants';
import { WORKFLOW_STAGES } from '@/lib/workflow';

type ColumnSlot = 'left' | 'center' | 'right';

const COLUMN_X: Record<ColumnSlot, number> = {
  left: 144,
  center: 450,
  right: 756,
};

const COLUMN_PLACEMENT_CLASS: Record<ColumnSlot, string> = {
  left: 'md:col-start-1',
  center: 'md:col-start-2',
  right: 'md:col-start-3',
};

const TILT_DIR_CLASS: Record<'left' | 'right' | 'forward', string> = {
  left: 'path-card-tilt-left',
  right: 'path-card-tilt-right',
  forward: 'path-card-tilt-forward',
};

function getCardTiltClass(
  slot: ColumnSlot,
  nextSlot: ColumnSlot | null,
  lit: boolean,
): string {
  const dir: 'left' | 'right' | 'forward' =
    slot === 'left'
      ? 'right'
      : slot === 'right'
        ? 'left'
        : nextSlot === 'left'
          ? 'left'
          : nextSlot === 'right'
            ? 'right'
            : 'forward';

  const shadowHover = !lit
    ? ''
    : dir === 'right'
      ? ' hover:shadow-[-12px_20px_38px_-12px_rgba(31,6,172,0.3)]'
      : dir === 'left'
        ? ' hover:shadow-[12px_20px_38px_-12px_rgba(31,6,172,0.3)]'
        : ' hover:shadow-[0_20px_38px_-12px_rgba(31,6,172,0.3)]';

  return `path-card-tilt ${lit ? '' : 'path-card-tilt-dim '}${TILT_DIR_CLASS[dir]}${shadowHover}`;
}

const ROLE_GOVERNANCE = [
  {
    code: 'ADMIN',
    role: 'Administrator',
    slot: 'center' as ColumnSlot,
    authority:
      'Mengelola master kategori beasiswa, direktori negara mitra, akun pengguna internal, penghapusan lunak berkas non-terminal, serta memantau log audit.',
    restriction:
      'Tidak dapat mengeksekusi verifikasi kelengkapan dokumen maupun disposisi/pengesahan pimpinan.',
  },
  {
    code: 'VERIFIKATOR',
    role: 'Tim Verifikator / Staf Beasiswa',
    slot: 'left' as ColumnSlot,
    authority:
      'Mencatat nominasi dan unggahan PDF resmi, memeriksa 5 butir checklist kelengkapan, menetapkan status revisi atau terverifikasi, serta menindaklanjuti disposisi PIC.',
    restriction:
      'Tidak dapat menerbitkan disposisi pimpinan, mengesahkan Tahap 04, atau mengubah akun pengguna.',
  },
  {
    code: 'PIMPINAN',
    role: 'Pimpinan Biro KTLN',
    slot: 'center' as ColumnSlot,
    authority:
      'Menelaah berkas terverifikasi, menunjuk PIC dan memberi instruksi disposisi, menetapkan penolakan resmi, serta menerbitkan pengesahan Tahap 04 dengan konfirmasi ulang kata sandi.',
    restriction:
      'Tidak dapat mengubah master kategori/negara mitra atau memodifikasi checklist verifikator.',
  },
] as const;

const PILLAR_CARDS = [
  {
    id: 'pdp',
    badge: 'UU PDP No. 27/2022',
    title: 'Pelindungan Data Pribadi ASN',
    description:
      'Pelacak publik menyamarkan 14 digit awal NIP (**************XXXX), mewajibkan kombinasi Nomor Surat Pengantar dan 4 digit akhir NIP, tanpa daftar peserta terbuka maupun unduhan PDF publik.',
    slot: 'left' as ColumnSlot,
    accentIconBg: 'bg-[#EEF3FD] text-[#0F42C0]',
    icon: ShieldCheck,
  },
  {
    id: 'spbe-audit',
    badge: 'Tata Kelola SPBE',
    title: 'Tata Kelola SPBE & Audit Append-Only',
    description:
      'Setiap login, verifikasi, disposisi, blokir duplikasi MOV-3, hingga ekspor CSV tercatat ke tabel log_aktivitas yang dilindungi trigger basis data agar tidak dapat diubah atau dihapus.',
    slot: 'center' as ColumnSlot,
    accentIconBg: 'bg-[#EEF3FD] text-[#0F42C0]',
    icon: Lock,
  },
  {
    id: 'tahap-04-limit',
    badge: 'Model Pra-BSrE',
    title: `Batasan Tahap 04 (${ENDORSEMENT_SIMULATION_LABEL})`,
    description:
      'Pada lingkungan lokal, pengesahan elektronik Tahap 04 dijalankan melalui adapter simulasi SHA-256 khusus Pimpinan Biro KTLN sebagai model pra-integrasi BSrE-BSSN.',
    slot: 'right' as ColumnSlot,
    accentIconBg: 'bg-[#E3EF4F] text-[#1F06AC]',
    icon: FileCheck2,
  },
] as const;

const WORKFLOW_CARD_META: ReadonlyArray<{
  slot: ColumnSlot;
  icon: typeof ClipboardList;
}> = [
  { slot: 'center', icon: ClipboardList },
  { slot: 'left', icon: FileCheck2 },
  { slot: 'center', icon: Compass },
  { slot: 'right', icon: CheckCircle2 },
];

function WaveConnector({
  from,
  to,
  lit,
  highlightStart = lit,
  highlightEnd = lit,
  paddedBridge = false,
}: {
  from: ColumnSlot;
  to: ColumnSlot;
  lit: boolean;
  highlightStart?: boolean;
  highlightEnd?: boolean;
  paddedBridge?: boolean;
}) {
  const x1 = COLUMN_X[from];
  const x2 = COLUMN_X[to];
  const d =
    x1 === x2
      ? `M ${x1} 0 L ${x2} 32`
      : `M ${x1} 0 C ${x1} 17, ${x2} 15, ${x2} 32`;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none ${paddedBridge ? 'px-4 sm:px-6' : ''}`}
    >
      {/* Mobile vertical rail */}
      <div className="flex justify-center md:hidden">
        <span
          className={`h-4 w-0.5 transition-colors duration-500 ${
            lit ? 'bg-gradient-to-b from-[#0F42C0] to-[#5882E8]' : 'bg-slate-400/50'
          }`}
        />
      </div>

      {/* Desktop compact 3-column SVG wave connector */}
      <div className="hidden h-8 w-full md:block">
        <svg viewBox="0 0 900 32" fill="none" className="h-full w-full overflow-visible" preserveAspectRatio="none">
          <path
            d={d}
            stroke={lit ? '#0F42C0' : '#94A3B8'}
            strokeOpacity={lit ? 1 : 0.45}
            strokeWidth={lit ? '2.5' : '2'}
            strokeDasharray={lit ? 'none' : '5 5'}
            strokeLinecap="round"
            className="transition-all duration-500"
          />
          <circle
            cx={x1}
            cy="3"
            r="3.5"
            fill={highlightStart ? '#E3EF4F' : '#94A3B8'}
            stroke={highlightStart ? '#0F42C0' : 'none'}
            strokeWidth="1.75"
          />
          <circle
            cx={x2}
            cy="29"
            r="3.5"
            fill={highlightEnd ? '#E3EF4F' : '#94A3B8'}
            stroke={highlightEnd ? '#0F42C0' : 'none'}
            strokeWidth="1.75"
          />
        </svg>
      </div>
    </div>
  );
}

interface GateHeaderProps {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  icon: typeof ShieldCheck;
  active: boolean;
  onSelect: () => void;
}

function GateHeader({
  id,
  badge,
  title,
  subtitle,
  icon: Icon,
  active,
  onSelect,
}: GateHeaderProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 md:gap-x-4">
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? 'step' : undefined}
        className={`md:col-start-2 w-full rounded-2xl border px-4 py-3.5 text-center ${getCardTiltClass(
          'center',
          null,
          active,
        )} ${
          active
            ? 'border-[#5882E8] bg-gradient-to-r from-[#1F06AC] to-[#0F42C0] text-white shadow-[0_18px_38px_-12px_rgba(31,6,172,0.45)] ring-4 ring-[#5882E8]/25'
            : 'border-slate-800 bg-[#0B0E26]/95 text-slate-300 opacity-75 shadow-none hover:opacity-95'
        }`}
      >
        <div className="flex items-center justify-center gap-2">
          <span
            className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-300 ${
              active ? 'bg-white/15 text-[#E3EF4F] ring-1 ring-white/25' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors duration-300 ${
              active
                ? 'bg-[#E3EF4F] text-[#1F06AC]'
                : 'border border-slate-700 bg-slate-800/90 text-slate-300'
            }`}
          >
            {active ? <Sparkles className="h-3 w-3" aria-hidden="true" /> : null}
            <span>{badge}</span>
          </span>
        </div>

        <h2
          id={id}
          className={`font-heading mt-2 text-base font-bold leading-snug transition-colors duration-300 ${
            active ? 'text-white' : 'text-slate-200'
          }`}
        >
          {title}
        </h2>

        <p
          className={`mt-1 text-xs leading-snug transition-colors duration-300 ${
            active ? 'text-[#EEF3FD]' : 'text-slate-300'
          }`}
        >
          {subtitle}
        </p>
      </button>
    </div>
  );
}

export function TentangGovernancePath() {
  const [activeGroup, setActiveGroup] = useState(0);
  const groupRefs = useRef<Array<HTMLElement | null>>([]);

  const updateActiveOnScroll = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const viewportFocusY = window.innerHeight * 0.45;
    let bestIndex = 0;
    let bestScore = Number.POSITIVE_INFINITY;

    groupRefs.current.forEach((node, index) => {
      if (!node) {
        return;
      }
      const rect = node.getBoundingClientRect();
      if (rect.height === 0 && rect.width === 0) {
        return;
      }

      const edgeDistance =
        viewportFocusY < rect.top
          ? rect.top - viewportFocusY
          : viewportFocusY > rect.bottom
            ? viewportFocusY - rect.bottom
            : 0;
      const centerDistance = Math.abs(rect.top + rect.height / 2 - viewportFocusY);
      const score = edgeDistance * 1000 + centerDistance;

      if (score < bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });

    if (Number.isFinite(bestScore)) {
      setActiveGroup(bestIndex);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    let frameId: number | null = null;
    const onScrollOrResize = () => {
      if (frameId !== null) {
        return;
      }
      frameId = window.requestAnimationFrame(() => {
        frameId = null;
        updateActiveOnScroll();
      });
    };

    updateActiveOnScroll();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
    };
  }, [updateActiveOnScroll]);

  const focusGroup = (index: number) => {
    setActiveGroup(index);
    const target = groupRefs.current[index];
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const group1Lit = activeGroup === 0;
  const group2Lit = activeGroup === 1;
  const group3Lit = activeGroup === 2;

  const activeSectionClass =
    'rounded-3xl border border-[#5882E8]/45 bg-gradient-to-b from-[#EEF3FD] via-[#F7FAFF] to-[#EEF3FD]/85 p-4 sm:p-6 shadow-[0_24px_56px_-18px_rgba(15,66,192,0.2)] ring-1 ring-[#0F42C0]/15 scroll-mt-24 transition-[border-color,background-color,opacity,box-shadow] duration-500';
  const inactiveSectionClass =
    'rounded-3xl border border-slate-800/80 bg-[#0D102A]/95 p-4 sm:p-6 opacity-65 shadow-none scroll-mt-24 transition-[border-color,background-color,opacity,box-shadow] duration-500';

  return (
    <div className="relative isolate mx-auto max-w-6xl py-1">
      {/* GROUP 1 Container: Pilar Kepatuhan SPBE & UU PDP (Kiri > Tengah > Kanan) */}
      <section
        ref={(el) => {
          groupRefs.current[0] = el;
        }}
        aria-labelledby="pilar-kepatuhan-heading"
        className={group1Lit ? activeSectionClass : inactiveSectionClass}
      >
        <GateHeader
          id="pilar-kepatuhan-heading"
          badge="Bagian Pertama · Kepatuhan"
          title="Pilar Kepatuhan SPBE & UU PDP No. 27 Tahun 2022"
          subtitle="Prinsip keamanan informasi, pelindungan identitas ASN, dan akuntabilitas proses."
          icon={ShieldCheck}
          active={group1Lit}
          onSelect={() => focusGroup(0)}
        />

        <WaveConnector from="center" to="left" lit={group1Lit} />

        {PILLAR_CARDS.map((card, index) => {
          const Icon = card.icon;
          const nextCard = PILLAR_CARDS[index + 1];
          const tiltClass = getCardTiltClass(
            card.slot,
            nextCard ? nextCard.slot : 'center',
            group1Lit,
          );

          return (
            <div key={card.id}>
              <div className="grid grid-cols-1 md:grid-cols-3 md:gap-x-4">
                <article
                  onClick={() => setActiveGroup(0)}
                  className={`${COLUMN_PLACEMENT_CLASS[card.slot]} ${tiltClass} rounded-2xl border p-3.5 text-left sm:p-4 ${
                    group1Lit
                      ? 'border-[#0F42C0]/60 bg-white text-slate-900 shadow-[0_14px_30px_-12px_rgba(15,66,192,0.2)] ring-1 ring-[#5882E8]/20'
                      : 'border-slate-800 bg-[#121638]/90 text-slate-300 shadow-none hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-300 ${
                        group1Lit
                          ? card.accentIconBg
                          : 'border border-slate-700 bg-slate-800/90 text-slate-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors duration-300 ${
                        group1Lit
                          ? 'bg-[#EEF3FD] text-[#1F06AC]'
                          : 'border border-slate-700 bg-slate-800/90 text-slate-300'
                      }`}
                    >
                      {card.badge}
                    </span>
                  </div>

                  <h3
                    className={`font-heading mt-2.5 text-sm font-bold leading-snug transition-colors duration-300 ${
                      group1Lit ? 'text-slate-900' : 'text-slate-100'
                    }`}
                  >
                    {card.title}
                  </h3>
                  <p
                    className={`mt-1 text-xs leading-relaxed transition-colors duration-300 ${
                      group1Lit ? 'text-slate-700' : 'text-slate-300'
                    }`}
                  >
                    {card.description}
                  </p>
                </article>
              </div>

              {nextCard ? (
                <WaveConnector from={card.slot} to={nextCard.slot} lit={group1Lit} />
              ) : null}
            </div>
          );
        })}
      </section>

      {/* Bridge from Card 3 (Right) into Gerbang 2 (Center) */}
      <WaveConnector
        from="right"
        to="center"
        lit={group1Lit || group2Lit}
        highlightStart={group1Lit}
        highlightEnd={group2Lit}
        paddedBridge
      />

      {/* GROUP 2 Container: Alur Pemrosesan Berkas 4 Tahap (Tengah > Kiri > Tengah > Kanan) */}
      <section
        ref={(el) => {
          groupRefs.current[1] = el;
        }}
        aria-labelledby="alur-pemrosesan-heading"
        className={group2Lit ? activeSectionClass : inactiveSectionClass}
      >
        <GateHeader
          id="alur-pemrosesan-heading"
          badge="Bagian Kedua · Alur Berkas"
          title="Alur Pemrosesan Berkas 4 Tahap"
          subtitle="Tahapan berurutan pengusulan beasiswa luar negeri ASN dari registrasi surat hingga pengesahan akhir."
          icon={Compass}
          active={group2Lit}
          onSelect={() => focusGroup(1)}
        />

        <WaveConnector from="center" to="center" lit={group2Lit} />

        <ol className="list-none p-0">
          {WORKFLOW_STAGES.map((stage, index) => {
            const meta = WORKFLOW_CARD_META[index];
            const Icon = meta.icon;
            const nextMeta = WORKFLOW_CARD_META[index + 1];
            const isFinal = index === WORKFLOW_STAGES.length - 1;
            const tiltClass = getCardTiltClass(
              meta.slot,
              nextMeta ? nextMeta.slot : 'center',
              group2Lit,
            );

            return (
              <li key={stage.step}>
                <div className="grid grid-cols-1 md:grid-cols-3 md:gap-x-4">
                  <div
                    onClick={() => setActiveGroup(1)}
                    className={`${COLUMN_PLACEMENT_CLASS[meta.slot]} ${tiltClass} rounded-2xl border p-3.5 text-left sm:p-4 ${
                      group2Lit
                        ? 'border-[#0F42C0]/60 bg-white text-slate-900 shadow-[0_14px_30px_-12px_rgba(15,66,192,0.2)] ring-1 ring-[#5882E8]/20'
                        : 'border-slate-800 bg-[#121638]/90 text-slate-300 shadow-none hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-300 ${
                          group2Lit
                            ? isFinal
                              ? 'bg-[#E3EF4F] text-[#1F06AC]'
                              : 'bg-[#0F42C0] text-white'
                            : 'border border-slate-700 bg-slate-800/90 text-slate-200'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors duration-300 ${
                          group2Lit
                            ? isFinal
                              ? 'bg-[#E3EF4F] text-[#1F06AC]'
                              : 'bg-[#EEF3FD] text-[#1F06AC]'
                            : 'border border-slate-700 bg-slate-800/90 text-slate-300'
                        }`}
                      >
                        Tahap {stage.step}
                      </span>
                    </div>

                    <h3
                      className={`font-heading mt-2.5 text-sm font-bold leading-snug transition-colors duration-300 ${
                        group2Lit ? 'text-slate-900' : 'text-slate-100'
                      }`}
                    >
                      {stage.title}
                    </h3>
                    <p
                      className={`mt-1 text-xs leading-relaxed transition-colors duration-300 ${
                        group2Lit ? 'text-slate-700' : 'text-slate-300'
                      }`}
                    >
                      {stage.description}
                    </p>
                  </div>
                </div>

                {nextMeta ? (
                  <WaveConnector from={meta.slot} to={nextMeta.slot} lit={group2Lit} />
                ) : null}
              </li>
            );
          })}
        </ol>
      </section>

      {/* Bridge from Card 7 (Right) into Gerbang 3 (Center) */}
      <WaveConnector
        from="right"
        to="center"
        lit={group2Lit || group3Lit}
        highlightStart={group2Lit}
        highlightEnd={group3Lit}
        paddedBridge
      />

      {/* GROUP 3 Container: Pemisahan Wewenang 3 Peran Internal (Tengah > Kiri > Tengah) */}
      <section
        ref={(el) => {
          groupRefs.current[2] = el;
        }}
        aria-labelledby="peran-internal-heading"
        className={group3Lit ? activeSectionClass : inactiveSectionClass}
      >
        <GateHeader
          id="peran-internal-heading"
          badge="Bagian Ketiga · Kewenangan"
          title="Pemisahan Wewenang 3 Peran Internal (Separation of Duties)"
          subtitle="Setiap peran hanya dapat menjalankan fungsi sesuai mandatnya pada alur 4 tahap."
          icon={UserCheck}
          active={group3Lit}
          onSelect={() => focusGroup(2)}
        />

        <WaveConnector from="center" to="center" lit={group3Lit} />

        {ROLE_GOVERNANCE.map((item, index) => {
          const nextItem = ROLE_GOVERNANCE[index + 1];
          const tiltClass = getCardTiltClass(
            item.slot,
            nextItem ? nextItem.slot : null,
            group3Lit,
          );
          const Icon =
            item.code === 'ADMIN'
              ? Settings2
              : item.code === 'VERIFIKATOR'
                ? FileCheck2
                : ShieldCheck;

          return (
            <div key={item.role}>
              <div className="grid grid-cols-1 md:grid-cols-3 md:gap-x-4">
                <article
                  onClick={() => setActiveGroup(2)}
                  className={`${COLUMN_PLACEMENT_CLASS[item.slot]} ${tiltClass} flex flex-col justify-between rounded-2xl border border-t-4 p-3.5 text-left sm:p-4 ${
                    group3Lit
                      ? 'border-[#0F42C0]/60 border-t-[#0F42C0] bg-white text-slate-900 shadow-[0_14px_30px_-12px_rgba(15,66,192,0.2)] ring-1 ring-[#5882E8]/20'
                      : 'border-slate-800 border-t-slate-600 bg-[#121638]/90 text-slate-300 shadow-none hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-300 ${
                          group3Lit
                            ? 'bg-[#EEF3FD] text-[#0F42C0]'
                            : 'border border-slate-700 bg-slate-800/90 text-slate-200'
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold transition-colors duration-300 ${
                          group3Lit
                            ? 'bg-[#E3EF4F] text-[#1F06AC]'
                            : 'border border-slate-700 bg-slate-800/90 text-slate-300'
                        }`}
                      >
                        {item.code}
                      </span>
                    </div>

                    <h3
                      className={`font-heading mt-2.5 text-sm font-bold leading-snug transition-colors duration-300 ${
                        group3Lit ? 'text-[#1F06AC]' : 'text-slate-100'
                      }`}
                    >
                      {item.role}
                    </h3>

                    <div
                      className={`mt-1.5 flex items-start gap-1.5 text-xs leading-relaxed transition-colors duration-300 ${
                        group3Lit ? 'text-slate-800' : 'text-slate-300'
                      }`}
                    >
                      <CheckCircle2
                        className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                          group3Lit ? 'text-[#0F42C0]' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <p>{item.authority}</p>
                    </div>
                  </div>

                  <div
                    className={`mt-2.5 flex items-start gap-1.5 rounded-xl border p-2.5 text-[11px] leading-snug transition-colors duration-300 ${
                      group3Lit
                        ? 'border-slate-200 bg-slate-50 text-slate-700'
                        : 'border-slate-700/80 bg-[#0B0E26]/90 text-slate-300'
                    }`}
                  >
                    <Ban
                      className={`mt-0.5 h-3 w-3 shrink-0 ${
                        group3Lit ? 'text-slate-600' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                    <p>
                      <span className={`font-semibold ${group3Lit ? 'text-slate-900' : 'text-slate-100'}`}>
                        Batasan:
                      </span>{' '}
                      {item.restriction}
                    </p>
                  </div>
                </article>
              </div>

              {nextItem ? (
                <WaveConnector from={item.slot} to={nextItem.slot} lit={group3Lit} />
              ) : null}
            </div>
          );
        })}
      </section>
    </div>
  );
}
