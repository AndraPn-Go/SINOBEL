import { CheckCircle2, Clock, FileSearch, ShieldAlert, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ENDORSEMENT_SIMULATION_LABEL } from '@shared/constants';
import type { PublicStageItem, PublicTrackDTO } from '@shared/types';
import {
  Alert,
  Button,
  Card,
  GlassCard,
  Input,
  StatusBadge,
} from '@/components/ui/Primitives';
import { ApiError, apiFetch } from '@/lib/api';

interface PublicTrackerCardProps {
  variant?: 'glass' | 'solid';
}

const STAGE_STATUS_TEXT: Record<PublicStageItem['status'], string> = {
  completed: 'Selesai',
  in_progress: 'Sedang Diproses',
  waiting: 'Menunggu',
  revision: 'Perlu Revisi',
  rejected: 'Ditolak',
  pending: 'Belum Dimulai',
};

function StageMarker({ status }: { status: PublicStageItem['status'] }) {
  if (status === 'completed') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-900">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'revision') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-900">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-900">
        <XCircle className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  if (status === 'in_progress' || status === 'waiting') {
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-900">
        <Clock className="h-4 w-4" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
      <Clock className="h-4 w-4" aria-hidden="true" />
    </span>
  );
}

export function PublicTrackerCard({ variant = 'glass' }: PublicTrackerCardProps) {
  const [nomorSurat, setNomorSurat] = useState('');
  const [nipLast4, setNipLast4] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [result, setResult] = useState<PublicTrackDTO | null>(null);

  const runTrack = async () => {
    const trimmedNomor = nomorSurat.trim();
    const trimmedNip = nipLast4.trim();

    if (!trimmedNomor) {
      setErrorMessage('Nomor surat pengantar wajib diisi.');
      setCanRetry(false);
      return;
    }

    if (!/^[0-9]{4}$/.test(trimmedNip)) {
      setErrorMessage('4 digit terakhir NIP harus berupa tepat 4 angka.');
      setCanRetry(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    setCanRetry(false);

    try {
      const dto = await apiFetch<PublicTrackDTO>('/api/public/track', {
        method: 'POST',
        body: JSON.stringify({
          nomor_surat: trimmedNomor,
          nip_last4: trimmedNip,
        }),
      });
      setResult(dto);
    } catch (error) {
      setResult(null);
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
        setCanRetry(error.status >= 500);
      } else {
        setErrorMessage('Layanan pelacakan tidak dapat dihubungi saat ini.');
        setCanRetry(true);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runTrack();
  };

  const handleReset = () => {
    setNomorSurat('');
    setNipLast4('');
    setResult(null);
    setErrorMessage(null);
    setCanRetry(false);
  };

  const Wrapper = variant === 'glass' ? GlassCard : Card;

  return (
    <Wrapper className="p-5 sm:p-6">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0F42C0] text-white shadow-sm shadow-[#1F06AC]/20">
            <FileSearch className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-heading text-lg font-bold text-slate-900">
              Lacak Progres Nominasi (4 Tahap)
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Pelacakan baca-saja untuk instansi pengusul dengan kombinasi Nomor Surat Pengantar dan
              4 digit terakhir NIP ASN.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          <Input
            id="tracker-nomor-surat"
            name="nomor_surat"
            label="Nomor Surat Pengantar"
            placeholder="Contoh: B-104/KTLN/05/2026"
            value={nomorSurat}
            onChange={(event) => setNomorSurat(event.target.value)}
            autoComplete="off"
            required
          />

          <Input
            id="tracker-nip-last4"
            name="nip_last4"
            label="4 Digit Terakhir NIP"
            placeholder="Contoh: 1003"
            value={nipLast4}
            onChange={(event) =>
              setNipLast4(event.target.value.replace(/[^0-9]/g, '').slice(0, 4))
            }
            maxLength={4}
            inputMode="numeric"
            pattern="[0-9]{4}"
            autoComplete="off"
            hint="Hanya 4 angka terakhir NIP peserta. Sistem tidak menampilkan daftar peserta publik."
            required
          />

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button type="submit" loading={loading} className="flex-1 sm:flex-none">
              {loading ? 'Memeriksa Berkas...' : 'Lacak Status'}
            </Button>
            {result || errorMessage || nomorSurat || nipLast4 ? (
              <Button type="button" variant="outline" onClick={handleReset} disabled={loading}>
                Atur Ulang
              </Button>
            ) : null}
          </div>
        </form>

        {errorMessage ? (
          <Alert
            variant="error"
            title="Hasil Pelacakan"
            onRetry={canRetry ? () => void runTrack() : undefined}
          >
            {errorMessage}
          </Alert>
        ) : null}

        {!result && !errorMessage && !loading ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
            <p className="font-semibold text-slate-900">Informasi Privasi UU PDP No. 27/2022</p>
            <p className="mt-1">
              Data identitas NIP disamarkan 14 digit awal (**************XXXX) dan dokumen PDF
              lampiran tidak dapat diunduh melalui portal publik.
            </p>
          </div>
        ) : null}

        {result ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-600">{result.nomor_surat}</p>
                <p className="font-heading text-base font-bold text-slate-900">
                  {result.nama_peserta}
                </p>
                <p className="text-xs text-slate-700">{result.instansi_pengusul}</p>
              </div>
              <StatusBadge status={result.status_alur} />
            </div>

            <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-600">NIP Tersamar</dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900">
                  {result.nip_peserta_masked}
                </dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-600">Skema Beasiswa</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{result.kategori_program}</dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-600">Negara Mitra</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{result.negara_mitra}</dd>
              </div>
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-slate-600">Tahun Anggaran</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{result.tahun_anggaran}</dd>
              </div>
            </dl>

            {result.catatan_revisi_publik ? (
              <Alert variant="warning" title="Catatan Perbaikan Berkas (Publik)">
                {result.catatan_revisi_publik}
              </Alert>
            ) : null}

            {result.alasan_terminal ? (
              <Alert variant="error" title="Keterangan Penghentian / Penolakan">
                {result.alasan_terminal}
              </Alert>
            ) : null}

            {result.pengesahan_mode === 'OFFLINE_SIMULATION' || result.status_alur === 'DISAHKAN' ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                <p className="font-semibold">
                  {result.pengesahan_label ?? ENDORSEMENT_SIMULATION_LABEL}
                </p>
                <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {result.pengesahan_nomor ? (
                    <p>
                      Nomor Pengesahan:{' '}
                      <span className="font-mono font-semibold">{result.pengesahan_nomor}</span>
                    </p>
                  ) : null}
                  {result.pengesahan_digest_prefix ? (
                    <p>
                      Awalan Digest SHA-256:{' '}
                      <span className="font-mono font-semibold">
                        {result.pengesahan_digest_prefix}
                      </span>
                    </p>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                Linimasa Proses 4 Tahap
              </h3>
              <ol className="mt-2.5 space-y-2.5">
                {result.stages.map((stage) => (
                  <li
                    key={stage.stage}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <StageMarker status={stage.status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">{stage.label}</p>
                        <span className="text-xs font-medium text-slate-700">
                          {STAGE_STATUS_TEXT[stage.status]}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-700">
                        {stage.description}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : null}
      </div>
    </Wrapper>
  );
}
