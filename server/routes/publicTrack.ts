import { Router } from 'express';
import { z } from 'zod';
import { projectPublicStages } from '../../shared/fsm';
import { maskNipPublic, normalizeNomorSurat, scrubSensitiveText } from '../../shared/privacy';
import type {
  DisposisiStatus,
  PublicAlumniDTO,
  PublicTrackDTO,
  StatusAlur,
} from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { AppError, asyncHandler, createRateLimiter, recordQueryTimingHeader } from '../middleware/security';

const publicTrackSchema = z.object({
  nomor_surat: z.string().trim().min(1, 'Nomor surat pengantar wajib diisi.').max(120),
  nip_last4: z
    .string()
    .trim()
    .regex(/^[0-9]{4}$/, '4 digit terakhir NIP harus berupa 4 angka.'),
});

interface PublicTrackRow {
  nomor_surat: string;
  tanggal_surat: string;
  tahun_anggaran: number;
  instansi_pengusul: string;
  nama_peserta: string;
  nip_peserta: string;
  kategori_program: string;
  negara_mitra: string;
  status_alur: StatusAlur;
  disposisi_status: DisposisiStatus;
  catatan_revisi_publik: string | null;
  alasan_terminal: string | null;
  terminal_from_status: StatusAlur | null;
  pengesahan_nomor: string | null;
  pengesahan_digest_sha256: string | null;
  endorsed_at: Date | string | null;
  updated_at: Date | string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export function createPublicTrackRouter(db: DbAdapter): Router {
  const router = Router();
  const publicTrackRateLimiter = createRateLimiter(15, 60_000);

  router.get(
    '/alumni',
    asyncHandler(async (_req, res) => {
      const result = await db.query<PublicAlumniDTO>(
        `SELECT
           a.id,
           a.nama_lengkap,
           a.instansi,
           k.nama_program AS kategori_nama,
           nm.nama_negara AS negara_nama,
           a.kampus_lembaga,
           a.tahun_lulus,
           a.ringkasan_capaian
         FROM alumni a
         LEFT JOIN kategori k ON k.id = a.kategori_id
         LEFT JOIN negara_mitra nm ON nm.id = a.negara_mitra_id
         WHERE a.tampil_publik = TRUE
         ORDER BY a.tahun_lulus DESC, a.nama_lengkap ASC
         LIMIT 6`,
      );
      res.status(200).json({ items: result.rows });
    }),
  );

  router.post(
    '/track',
    publicTrackRateLimiter,
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const { nomor_surat, nip_last4 } = publicTrackSchema.parse(req.body ?? {});
      const nomorSuratNorm = normalizeNomorSurat(nomor_surat);

      const result = await db.query<PublicTrackRow>(
        `SELECT
           n.nomor_surat,
           TO_CHAR(n.tanggal_surat, 'YYYY-MM-DD') AS tanggal_surat,
           n.tahun_anggaran,
           n.instansi_pengusul,
           n.nama_peserta,
           n.nip_peserta,
           k.nama_program AS kategori_program,
           nm.nama_negara AS negara_mitra,
           n.status_alur,
           n.disposisi_status,
           n.catatan_revisi_publik,
           n.alasan_terminal,
           n.terminal_from_status,
           n.pengesahan_nomor,
           n.pengesahan_digest_sha256,
           n.endorsed_at,
           n.updated_at
         FROM nominasi n
         INNER JOIN kategori k ON k.id = n.kategori_id
         INNER JOIN negara_mitra nm ON nm.id = n.negara_mitra_id
         WHERE n.deleted_at IS NULL
           AND n.nomor_surat_norm = $1
           AND RIGHT(n.nip_peserta, 4) = $2
         ORDER BY
           CASE WHEN n.status_alur NOT IN ('DITOLAK', 'DIBATALKAN') THEN 0 ELSE 1 END ASC,
           n.updated_at DESC
         LIMIT 1`,
        [nomorSuratNorm, nip_last4],
      );

      const row = result.rows[0];
      if (!row) {
        recordQueryTimingHeader(res, startMs, 'POST /api/public/track');
        throw new AppError(404, 'NOT_FOUND', 'Data tidak ditemukan');
      }

      const scrubbedRevisionNote = row.catatan_revisi_publik
        ? scrubSensitiveText(row.catatan_revisi_publik)
        : null;
      const scrubbedTerminalReason = row.alasan_terminal
        ? scrubSensitiveText(row.alasan_terminal)
        : null;

      const projection = projectPublicStages({
        status_alur: row.status_alur,
        disposisi_status: row.disposisi_status,
        catatan_revisi_publik: scrubbedRevisionNote,
        alasan_terminal: scrubbedTerminalReason,
        terminal_from_status: row.terminal_from_status,
        pengesahan_nomor: row.pengesahan_nomor,
      });

      const isEndorsed = row.status_alur === 'DISAHKAN';
      const digestPrefix =
        isEndorsed && row.pengesahan_digest_sha256
          ? row.pengesahan_digest_sha256.slice(0, 16)
          : null;

      const dto: PublicTrackDTO = {
        nomor_surat: row.nomor_surat,
        tanggal_surat: row.tanggal_surat,
        tahun_anggaran: Number(row.tahun_anggaran),
        instansi_pengusul: scrubSensitiveText(row.instansi_pengusul),
        nama_peserta: scrubSensitiveText(row.nama_peserta),
        nip_peserta_masked: maskNipPublic(row.nip_peserta),
        kategori_program: row.kategori_program,
        negara_mitra: row.negara_mitra,
        status_alur: row.status_alur,
        disposisi_status: row.disposisi_status,
        currentStage: projection.currentStage,
        isTerminal: projection.isTerminal,
        stages: projection.stages,
        catatan_revisi_publik: projection.revisionNote,
        alasan_terminal: projection.terminalReason,
        pengesahan_nomor: projection.endorsementNumber,
        pengesahan_digest_prefix: digestPrefix,
        pengesahan_mode: projection.endorsementMode,
        pengesahan_label: projection.endorsementLabel,
        endorsed_at: isEndorsed && row.endorsed_at ? toIsoString(row.endorsed_at) : null,
        updated_at: toIsoString(row.updated_at),
      };

      recordQueryTimingHeader(res, startMs, 'POST /api/public/track');
      res.status(200).json(dto);
    }),
  );

  return router;
}
