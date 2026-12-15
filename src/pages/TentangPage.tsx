import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileCheck2,
  HardDrive,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { TentangGovernancePath } from '@/components/TentangGovernancePath';
import { Alert, Badge, Button, GlassCard } from '@/components/ui/Primitives';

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

const HERO_TITLE = 'Tentang SINOBEL dan Tata Kelola Biro KTLN';
const HERO_SUBTITLE =
  'Pusat nominasi dan verifikasi beasiswa luar negeri ASN berbasis PostgreSQL offline.';

interface ScatterWordToken {
  word: string;
  chars: Array<{
    char: string;
    tx: number;
    ty: number;
    rot: number;
    delayMs: number;
    floatX: number;
    floatY: number;
    floatRot: number;
    floatDurSec: string;
    floatDelaySec: string;
  }>;
}

function buildScatterTokens(text: string, seedOffset: number): ScatterWordToken[] {
  const words = text.split(' ');
  let charCursor = 0;

  return words.map((word) => {
    const chars = Array.from(word).map((char) => {
      const idx = charCursor + seedOffset;
      charCursor += 1;
      const angle = ((idx * 137.5) % 360) * (Math.PI / 180);
      const radiusX = 110 + (idx % 6) * 34;
      const radiusY = 68 + (idx % 5) * 26;
      const tx = Math.round(Math.cos(angle) * radiusX);
      const ty = Math.round(Math.sin(angle) * radiusY + (idx % 2 === 0 ? -16 : 20));
      const rot = ((idx * 29) % 72) - 36;
      const delayMs = (idx % 9) * 22;

      const floatX = (idx % 2 === 0 ? 1 : -1) * (6 + (idx % 4) * 3);
      const floatY = (idx % 3 === 0 ? -1 : 1) * (7 + (idx % 5) * 2.5);
      const floatRot = (idx % 2 === 0 ? 1 : -1) * (5 + (idx % 4) * 3);
      const floatDurSec = `${(4.4 + (idx % 5) * 0.65).toFixed(2)}s`;
      const floatDelaySec = `${-((idx % 7) * 0.55).toFixed(2)}s`;

      return {
        char,
        tx,
        ty,
        rot,
        delayMs,
        floatX,
        floatY,
        floatRot,
        floatDurSec,
        floatDelaySec,
      };
    });

    return { word, chars };
  });
}

const HERO_TITLE_TOKENS = buildScatterTokens(HERO_TITLE, 1);
const HERO_SUBTITLE_TOKENS = buildScatterTokens(HERO_SUBTITLE, 47);

function ScatterText({
  tokens,
  scattered,
}: {
  tokens: ScatterWordToken[];
  scattered: boolean;
}) {
  return (
    <span className="inline-flex flex-wrap justify-center gap-x-[0.34em] gap-y-1.5">
      {tokens.map((token, wordIdx) => (
        <span key={`${token.word}-${wordIdx}`} className="inline-flex tracking-[0.015em]">
          {token.chars.map((item, charIdx) => {
            const floatVars = {
              '--float-x': `${item.floatX}px`,
              '--float-y': `${item.floatY}px`,
              '--float-rot': `${item.floatRot}deg`,
              '--float-dur': item.floatDurSec,
              '--float-delay': item.floatDelaySec,
            } as CSSProperties;

            return (
              <span
                key={`${wordIdx}-${charIdx}`}
                aria-hidden="true"
                style={{
                  transform: scattered
                    ? `translate3d(${item.tx}px, ${item.ty}px, 0) rotate(${item.rot}deg) scale(0.9)`
                    : 'translate3d(0, 0, 0) rotate(0deg) scale(1)',
                  opacity: scattered ? 0.32 : 1,
                  transitionDelay: `${item.delayMs}ms`,
                }}
                className={`inline-block transition-[transform,opacity] duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  scattered ? 'will-change-[transform,opacity]' : ''
                }`}
              >
                <span
                  style={floatVars}
                  className={`inline-block ${scattered ? 'space-float-char' : ''}`}
                >
                  {item.char}
                </span>
              </span>
            );
          })}
        </span>
      ))}
    </span>
  );
}

export function TentangPage() {
  const [showHealth, setShowHealth] = useState<boolean>(false);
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
      {/* 1. Interactive Hero Stage: Centered Text -> Letter Scatter + Top-Drop Status Card */}
      <section className="ktln-hero-backdrop relative flex min-h-[480px] items-center justify-center overflow-hidden rounded-3xl px-6 py-12 text-white shadow-[0_24px_50px_-16px_rgba(31,6,172,0.28)] sm:min-h-[450px] sm:px-10">
        {/* Centered Initial Text + Trigger Button */}
        <div
          aria-hidden={showHealth}
          className={`relative z-10 mx-auto flex max-w-3xl flex-col items-center text-center transition-opacity duration-700 ${
            showHealth ? 'pointer-events-none' : ''
          }`}
        >
          <span
            className={`inline-flex items-center rounded-full border border-[#E3EF4F]/45 bg-[#120B59]/55 px-4 py-1 text-xs font-semibold uppercase tracking-wider text-[#E3EF4F] transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              showHealth ? '-translate-y-10 scale-90 opacity-0' : 'translate-y-0 scale-100 opacity-100'
            }`}
          >
            Biro Kerja Sama Teknik Luar Negeri - Kemensetneg RI
          </span>

          <h1
            aria-label={HERO_TITLE}
            className="font-heading mt-5 text-2xl font-bold leading-snug text-white sm:text-4xl sm:leading-snug"
          >
            <ScatterText tokens={HERO_TITLE_TOKENS} scattered={showHealth} />
          </h1>

          <p
            aria-label={HERO_SUBTITLE}
            className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-100 sm:text-base"
          >
            <ScatterText tokens={HERO_SUBTITLE_TOKENS} scattered={showHealth} />
          </p>

          <div
            className={`mt-7 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              showHealth ? 'translate-y-10 scale-90 opacity-0' : 'translate-y-0 scale-100 opacity-100'
            }`}
          >
            <button
              type="button"
              tabIndex={showHealth ? -1 : 0}
              onClick={() => setShowHealth(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#E3EF4F] px-6 py-2.5 text-sm font-semibold text-[#0F172A] shadow-md shadow-[#120B59]/30 transition-colors hover:bg-[#D7E535]"
            >
              <Database className="h-4 w-4" aria-hidden="true" />
              <span>Lihat Status Infrastruktur Offline</span>
            </button>
          </div>
        </div>

        {/* Status Infrastruktur Offline Card Dropping from Top-Center inside Blue Container */}
        <div
          aria-hidden={!showHealth}
          className={`absolute inset-x-4 z-20 mx-auto max-w-lg transition-all duration-1000 ease-[cubic-bezier(0.16,1,0.3,1)] sm:inset-x-6 ${
            showHealth
              ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
              : 'pointer-events-none -translate-y-[130%] scale-95 opacity-0'
          }`}
        >
          <GlassCard className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20">
                  <Database className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-heading text-base font-bold text-slate-900">
                    Status Infrastruktur Offline
                  </h2>
                  <p className="text-xs text-slate-600">Adaptor PostgreSQL / PGlite & PDF lokal</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  tabIndex={showHealth ? 0 : -1}
                  onClick={() => void loadHealth()}
                  disabled={healthLoading}
                  aria-label="Muat ulang status infrastruktur"
                  className="shrink-0 rounded-full px-3"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Segarkan</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  tabIndex={showHealth ? 0 : -1}
                  onClick={() => setShowHealth(false)}
                  className="shrink-0 rounded-full px-3.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kembali</span>
                </Button>
              </div>
            </div>

            <div className="mt-4">
              {healthLoading ? (
                <div className="rounded-xl border border-slate-200 bg-white/80 p-4 text-sm text-slate-700">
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
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5">
                    <span className="text-sm font-medium text-slate-700">Status Sistem</span>
                    <Badge tone={health.ok ? 'success' : 'warning'}>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{health.ok ? 'Sehat (Siap Operasi)' : 'Perlu Perhatian'}</span>
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <Database className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                      <span>Driver Basis Data</span>
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {health.dbDriver}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <FileCheck2 className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                      <span>Versi Migrasi Skema</span>
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {health.migrationVersion ?? 'Belum Termigrasi'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5">
                    <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                      <HardDrive className="h-4 w-4 text-[#0F42C0]" aria-hidden="true" />
                      <span>Direktori PDF Lokal</span>
                    </span>
                    <Badge tone={health.uploadDirWritable ? 'success' : 'danger'}>
                      {health.uploadDirWritable ? 'Siap Tulis' : 'Tidak Dapat Menulis'}
                    </Badge>
                  </div>
                </div>
              ) : null}
            </div>
          </GlassCard>
        </div>
      </section>

      {/* 2. Unified 3-Group 10-Card Scroll-Spotlight Path */}
      <TentangGovernancePath />
    </div>
  );
}
