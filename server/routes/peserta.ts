import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ENDORSEMENT_SIMULATION_LABEL } from '../../shared/constants';
import { projectPublicStages } from '../../shared/fsm';
import { maskNipOfficer, normalizeNomorSurat } from '../../shared/privacy';
import type {
  DisposisiStatus,
  PesertaOverviewDTO,
  PesertaProfileDTO,
  ScholarshipCategoryType,
  StatusAlur,
} from '../../shared/types';
import type { AppConfig } from '../config';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';
import { recordAuditLog } from '../services/audit';
import {
  createAvatarUploadMiddleware,
  deleteAvatarByKeyQuietly,
  resolveSafeAvatarPath,
  saveValidatedAvatar,
} from '../services/avatarStorage';
import { createNotificationForUser, createNotificationsForRoles } from '../services/notifications';
import { hashPassword, verifyPassword } from '../services/password';
import {
  createPdfUploadMiddleware,
  deletePdfByKeyQuietly,
  deletePdfFileQuietly,
  inspectAndValidatePdf,
} from '../services/pdfStorage';

interface PesertaProfileRow {
  id: string;
  username: string;
  email: string | null;
  full_name: string;
  nip_petugas: string | null;
  no_wa: string | null;
  jabatan: string;
  avatar_storage_key: string | null;
  avatar_mime: string | null;
  updated_at: Date | string;
}

const optionalNipSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    const trimmed = typeof val === 'string' ? val.trim() : '';
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine((val) => val === null || /^[0-9]{18}$/.test(val), {
    message: 'NIP harus berupa tepat 18 digit angka.',
  });

const optionalWaSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (typeof val !== 'string') return null;
    const compact = val.trim().replace(/[\s-]/g, '').replace(/^\+/, '');
    return compact.length > 0 ? compact : null;
  })
  .refine((val) => val === null || /^(08|628)[0-9]{7,13}$/.test(val), {
    message: 'Nomor WhatsApp harus diawali 08 atau 628 dan terdiri dari 9 hingga 15 digit angka.',
  });

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(1, 'Nama lengkap wajib diisi.').max(120),
  nip_petugas: optionalNipSchema,
  no_wa: optionalWaSchema,
  instansi: z.string().trim().min(1, 'Asal instansi wajib diisi.').max(120),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Kata sandi saat ini wajib diisi.').max(200),
  new_password: z
    .string()
    .min(8, 'Kata sandi baru minimal 8 karakter.')
    .max(200, 'Kata sandi baru maksimal 200 karakter.')
    .refine((v) => v.replace(/\s+/g, '').length >= 8, {
      message: 'Kata sandi baru minimal 8 karakter non-spasi.',
    }),
});

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapPesertaProfileRow(row: PesertaProfileRow): PesertaProfileDTO {
  return {
    id: row.id,
    email: row.email ?? row.username,
    full_name: row.full_name,
    nip_petugas: row.nip_petugas,
    nip_petugas_masked: maskNipOfficer(row.nip_petugas),
    no_wa: row.no_wa,
    instansi: row.jabatan === 'Peserta' ? '' : row.jabatan,
    has_avatar: Boolean(row.avatar_storage_key),
    avatar_url: row.avatar_storage_key
      ? `/api/peserta/profile/avatar?v=${encodeURIComponent(row.avatar_storage_key)}`
      : null,
    updated_at: toIsoString(row.updated_at),
  };
}

function handleAvatarUploadMiddleware(): RequestHandler {
  const uploader = createAvatarUploadMiddleware();
  return (req, res, next) => {
    uploader(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(413, 'AVATAR_TOO_LARGE', 'Ukuran foto profil maksimal 2 MB.'));
        return;
      }
      next(err);
    });
  };
}

async function fetchProfileRow(db: DbAdapter, userId: string): Promise<PesertaProfileRow> {
  const res = await db.query<PesertaProfileRow>(
    `SELECT id, username, email, full_name, nip_petugas, no_wa, jabatan, avatar_storage_key, avatar_mime, updated_at
     FROM users
     WHERE id = $1
     LIMIT 1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Profil peserta tidak ditemukan.');
  }
  return row;
}

export function createPesertaRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();
  const pesertaOnly: RequestHandler[] = [requireAuth, requireRole(['PESERTA'])];

  router.get(
    '/profile',
    ...pesertaOnly,
    asyncHandler(async (req, res) => {
      const row = await fetchProfileRow(db, req.authUser!.id);
      res.status(200).json(mapPesertaProfileRow(row));
    }),
  );

  router.put(
    '/profile',
    ...pesertaOnly,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const payload = updateProfileSchema.parse(req.body);

      const updated = await db.transaction(async (tx) => {
        const updateRes = await tx.query<PesertaProfileRow>(
          `UPDATE users
           SET full_name = $2,
               nip_petugas = $3,
               no_wa = $4,
               jabatan = $5,
               updated_at = NOW()
           WHERE id = $1
           RETURNING id, username, email, full_name, nip_petugas, no_wa, jabatan, avatar_storage_key, avatar_mime, updated_at`,
          [actor.id, payload.full_name, payload.nip_petugas, payload.no_wa, payload.instansi],
        );
        const row = updateRes.rows[0];
        if (!row) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Profil peserta tidak ditemukan.');
        }

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: 'PESERTA',
          action: 'PESERTA_PROFILE_UPDATED',
          entityType: 'users',
          entityId: actor.id,
          summary: `Peserta ${row.email ?? row.username} memperbarui profil`,
          details: {
            nip_masked: maskNipOfficer(row.nip_petugas),
            has_no_wa: Boolean(row.no_wa),
            instansi: row.jabatan,
          },
        });

        return mapPesertaProfileRow(row);
      });

      res.status(200).json(updated);
    }),
  );

  router.post(
    '/profile/avatar',
    ...pesertaOnly,
    handleAvatarUploadMiddleware(),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const saved = await saveValidatedAvatar(activeConfig.uploadDir, req.file?.buffer);

      let oldKey: string | null = null;
      let updatedDto: PesertaProfileDTO;

      try {
        updatedDto = await db.transaction(async (tx) => {
          const prevRes = await tx.query<{ avatar_storage_key: string | null }>(
            'SELECT avatar_storage_key FROM users WHERE id = $1 LIMIT 1',
            [actor.id],
          );
          oldKey = prevRes.rows[0]?.avatar_storage_key ?? null;

          const updateRes = await tx.query<PesertaProfileRow>(
            `UPDATE users
             SET avatar_storage_key = $2,
                 avatar_mime = $3,
                 updated_at = NOW()
             WHERE id = $1
             RETURNING id, username, email, full_name, nip_petugas, no_wa, jabatan, avatar_storage_key, avatar_mime, updated_at`,
            [actor.id, saved.storageKey, saved.mime],
          );
          const row = updateRes.rows[0];
          if (!row) {
            throw new AppError(404, 'USER_NOT_FOUND', 'Profil peserta tidak ditemukan.');
          }

          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: actor.id,
            actorRole: 'PESERTA',
            action: 'PESERTA_AVATAR_UPDATED',
            entityType: 'users',
            entityId: actor.id,
            summary: `Peserta ${row.email ?? row.username} memperbarui foto profil`,
            details: { mime: saved.mime },
          });

          return mapPesertaProfileRow(row);
        });
      } catch (err) {
        await deleteAvatarByKeyQuietly(activeConfig.uploadDir, saved.storageKey);
        throw err;
      }

      if (oldKey && oldKey !== saved.storageKey) {
        await deleteAvatarByKeyQuietly(activeConfig.uploadDir, oldKey);
      }

      res.status(200).json(updatedDto);
    }),
  );

  router.get(
    '/profile/avatar',
    ...pesertaOnly,
    asyncHandler(async (req, res, next) => {
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const row = await fetchProfileRow(db, req.authUser!.id);
      if (!row.avatar_storage_key || !row.avatar_mime) {
        throw new AppError(404, 'AVATAR_NOT_FOUND', 'Foto profil belum tersedia.');
      }

      const filePath = resolveSafeAvatarPath(activeConfig.uploadDir, row.avatar_storage_key);
      if (!fs.existsSync(filePath)) {
        throw new AppError(404, 'AVATAR_NOT_FOUND', 'Berkas foto profil tidak ditemukan.');
      }

      res.setHeader('Content-Type', row.avatar_mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');

      const stream = fs.createReadStream(filePath);
      stream.on('error', next);
      stream.pipe(res);
    }),
  );

  router.delete(
    '/profile/avatar',
    ...pesertaOnly,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;

      let oldKey: string | null = null;
      const updatedDto = await db.transaction(async (tx) => {
        const prevRes = await tx.query<{ avatar_storage_key: string | null }>(
          'SELECT avatar_storage_key FROM users WHERE id = $1 LIMIT 1',
          [actor.id],
        );
        oldKey = prevRes.rows[0]?.avatar_storage_key ?? null;

        const updateRes = await tx.query<PesertaProfileRow>(
          `UPDATE users
           SET avatar_storage_key = NULL,
               avatar_mime = NULL,
               updated_at = NOW()
           WHERE id = $1
           RETURNING id, username, email, full_name, nip_petugas, no_wa, jabatan, avatar_storage_key, avatar_mime, updated_at`,
          [actor.id],
        );
        const row = updateRes.rows[0];
        if (!row) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Profil peserta tidak ditemukan.');
        }

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: 'PESERTA',
          action: 'PESERTA_AVATAR_REMOVED',
          entityType: 'users',
          entityId: actor.id,
          summary: `Peserta ${row.email ?? row.username} menghapus foto profil`,
          details: {},
        });

        return mapPesertaProfileRow(row);
      });

      if (oldKey) {
        await deleteAvatarByKeyQuietly(activeConfig.uploadDir, oldKey);
      }

      res.status(200).json(updatedDto);
    }),
  );

  router.put(
    '/profile/password',
    ...pesertaOnly,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const payload = changePasswordSchema.parse(req.body);

      if (payload.current_password === payload.new_password) {
        throw new AppError(
          422,
          'PASSWORD_UNCHANGED',
          'Kata sandi baru harus berbeda dari kata sandi saat ini.',
        );
      }

      await db.transaction(async (tx) => {
        const userRes = await tx.query<{ password_hash: string; username: string; email: string | null }>(
          'SELECT password_hash, username, email FROM users WHERE id = $1 LIMIT 1',
          [actor.id],
        );
        const row = userRes.rows[0];
        if (!row) {
          throw new AppError(404, 'USER_NOT_FOUND', 'Akun peserta tidak ditemukan.');
        }

        if (!verifyPassword(payload.current_password, row.password_hash)) {
          throw new AppError(401, 'INVALID_PASSWORD', 'Kata sandi saat ini tidak sesuai.');
        }

        const nextHash = hashPassword(payload.new_password);
        await tx.query(
          'UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1',
          [actor.id, nextHash],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: 'PESERTA',
          action: 'PESERTA_PASSWORD_CHANGED',
          entityType: 'users',
          entityId: actor.id,
          summary: `Peserta ${row.email ?? row.username} memperbarui kata sandi`,
          details: {},
        });
      });

      res.status(200).json({ ok: true });
    }),
  );

  // =========================================================================
  // PESERTA CATALOG, OVERVIEW, SELF-SERVICE APPLICATION & TRACKING
  // =========================================================================

  function getCurrentYear(): number {
    return new Date().getFullYear();
  }

  function getOfficialAnnouncements(year: number): PesertaOverviewDTO['announcements'] {
    return [
      {
        id: 'ann-1',
        tag: 'Ketentuan',
        title: 'Kebijakan 1 Kategori Beasiswa per Tahun Anggaran',
        body: 'Setiap peserta hanya dapat mengajukan 1 kategori beasiswa dalam tahun anggaran yang sama. Pengajuan yang berstatus DITOLAK tetap mengunci kuota pendaftaran di tahun tersebut.',
        dateLabel: `Tahun Anggaran ${year}`,
      },
      {
        id: 'ann-2',
        tag: 'Dokumen',
        title: 'Penggabungan Berkas PDF Resmi (Maks. 10 MB)',
        body: 'Seluruh syarat sesuai kategori jalur beasiswa yang dipilih wajib disatukan dalam 1 dokumen PDF resmi dan dilengkapi melalui formulir Opsi Beasiswa.',
        dateLabel: 'Panduan Pengajuan',
      },
      {
        id: 'ann-3',
        tag: 'Privasi',
        title: 'Pelindungan Data Kepegawaian (UU PDP No. 27/2022)',
        body: 'Lengkapi Nama Lengkap, NIP 18 digit, Nomor WhatsApp, dan Asal Instansi di menu Pengaturan agar komunikasi dan verifikasi berjalan lancar.',
        dateLabel: 'Tata Kelola Biro KTLN',
      },
    ];
  }

  interface PesertaNominasiRow {
    id: string;
    nomor_surat: string;
    tanggal_surat: string;
    tahun_anggaran: number;
    perihal: string;
    instansi_pengusul: string;
    nama_peserta: string;
    nip_peserta: string;
    kategori_id: string;
    kategori_nama: string;
    kategori_jenis: ScholarshipCategoryType;
    negara_mitra_id: string;
    negara_nama: string;
    pdf_original_name: string;
    pdf_version: number;
    status_alur: StatusAlur;
    disposisi_status: DisposisiStatus;
    catatan_revisi_publik: string | null;
    alasan_terminal: string | null;
    terminal_from_status: StatusAlur | null;
    pengesahan_nomor: string | null;
    pengesahan_digest_sha256: string | null;
    pengesahan_mode: string | null;
    endorsed_at: Date | string | null;
    data_tambahan_json: Record<string, string> | null;
    updated_at: Date | string;
  }

  function mapPesertaSubmission(row: PesertaNominasiRow) {
    const projected = projectPublicStages({
      status_alur: row.status_alur,
      disposisi_status: row.disposisi_status,
      catatan_revisi_publik: row.catatan_revisi_publik,
      alasan_terminal: row.alasan_terminal,
      terminal_from_status: row.terminal_from_status,
      pengesahan_nomor: row.pengesahan_nomor,
    });
    return {
      id: row.id,
      nomor_surat: row.nomor_surat,
      tanggal_surat: row.tanggal_surat,
      tahun_anggaran: Number(row.tahun_anggaran),
      perihal: row.perihal,
      instansi_pengusul: row.instansi_pengusul,
      nama_peserta: row.nama_peserta,
      nip_peserta_masked: maskNipOfficer(row.nip_peserta),
      kategori_id: row.kategori_id,
      kategori_nama: row.kategori_nama,
      kategori_jenis: row.kategori_jenis,
      negara_mitra_id: row.negara_mitra_id,
      negara_nama: row.negara_nama,
      pdf_original_name: row.pdf_original_name,
      pdf_version: Number(row.pdf_version),
      status_alur: row.status_alur,
      disposisi_status: row.disposisi_status,
      currentStage: projected.currentStage,
      isTerminal: projected.isTerminal,
      stages: projected.stages,
      catatan_revisi_publik: row.catatan_revisi_publik,
      alasan_terminal: row.alasan_terminal,
      pengesahan_nomor: row.pengesahan_nomor,
      pengesahan_digest_prefix: row.pengesahan_digest_sha256
        ? row.pengesahan_digest_sha256.slice(0, 16)
        : null,
      pengesahan_label: row.pengesahan_nomor ? ENDORSEMENT_SIMULATION_LABEL : null,
      endorsed_at: row.endorsed_at ? toIsoString(row.endorsed_at) : null,
      data_tambahan_json: row.data_tambahan_json ?? {},
      updated_at: toIsoString(row.updated_at),
    };
  }

  const PESERTA_NOMINASI_SQL = `
    SELECT
      n.id, n.nomor_surat, n.tanggal_surat::text AS tanggal_surat, n.tahun_anggaran,
      n.perihal, n.instansi_pengusul, n.nama_peserta, n.nip_peserta,
      n.kategori_id, k.nama_program AS kategori_nama, k.jenis_dokumen AS kategori_jenis,
      n.negara_mitra_id, nm.nama_negara AS negara_nama,
      n.pdf_original_name, n.pdf_version, n.status_alur, n.disposisi_status,
      n.catatan_revisi_publik, n.alasan_terminal, n.terminal_from_status,
      n.pengesahan_nomor, n.pengesahan_digest_sha256, n.pengesahan_mode,
      n.endorsed_at, n.data_tambahan_json, n.updated_at
    FROM nominasi n
    INNER JOIN kategori k ON k.id = n.kategori_id
    INNER JOIN negara_mitra nm ON nm.id = n.negara_mitra_id
  `;

  router.get(
    '/overview',
    ...pesertaOnly,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const currentYear = getCurrentYear();
      const [profileRow, unreadRes, activeRes] = await Promise.all([
        fetchProfileRow(db, userId),
        db.query<{ cnt: number }>(
          'SELECT COUNT(*)::int AS cnt FROM notifikasi WHERE user_id = $1 AND is_read = FALSE',
          [userId],
        ),
        db.query<PesertaNominasiRow>(
          `${PESERTA_NOMINASI_SQL}
           WHERE n.peserta_user_id = $1
             AND n.deleted_at IS NULL
             AND n.tahun_anggaran = $2
             AND n.status_alur <> 'DIBATALKAN'
           ORDER BY n.updated_at DESC
           LIMIT 1`,
          [userId, currentYear],
        ),
      ]);

      const activeRow = activeRes.rows[0];
      const profileComplete = Boolean(
        profileRow.full_name &&
          profileRow.nip_petugas &&
          profileRow.no_wa &&
          profileRow.jabatan &&
          profileRow.jabatan !== 'Peserta',
      );

      const dto: PesertaOverviewDTO = {
        tahun_anggaran: currentYear,
        profile_complete: profileComplete,
        unread_notifications: Number(unreadRes.rows[0]?.cnt ?? 0),
        active_application: activeRow
          ? {
              id: activeRow.id,
              nomor_surat: activeRow.nomor_surat,
              kategori_id: activeRow.kategori_id,
              kategori_nama: activeRow.kategori_nama,
              kategori_jenis: activeRow.kategori_jenis,
              negara_nama: activeRow.negara_nama,
              status_alur: activeRow.status_alur,
              disposisi_status: activeRow.disposisi_status,
              locked_for_year: true,
              updated_at: toIsoString(activeRow.updated_at),
            }
          : null,
        announcements: getOfficialAnnouncements(currentYear),
      };
      res.status(200).json(dto);
    }),
  );

  router.get(
    '/catalog',
    ...pesertaOnly,
    asyncHandler(async (_req, res) => {
      const [catRes, countryRes] = await Promise.all([
        db.query(
          `SELECT id, kode_kategori, nama_program, jenis_dokumen, kuota_tahunan, deskripsi
           FROM kategori
           WHERE is_active = TRUE
           ORDER BY kode_kategori ASC`,
        ),
        db.query(
          `SELECT id, kode_negara, nama_negara, lembaga_donor, skema_kemitraan, kawasan_geografis, fokus_sektor
           FROM negara_mitra
           WHERE is_active = TRUE
           ORDER BY nama_negara ASC`,
        ),
      ]);
      res.status(200).json({ categories: catRes.rows, countries: countryRes.rows });
    }),
  );

  router.get(
    '/pengajuan',
    ...pesertaOnly,
    asyncHandler(async (req, res) => {
      const result = await db.query<PesertaNominasiRow>(
        `${PESERTA_NOMINASI_SQL}
         WHERE n.peserta_user_id = $1 AND n.deleted_at IS NULL
         ORDER BY n.tahun_anggaran DESC, n.updated_at DESC`,
        [req.authUser!.id],
      );
      res.status(200).json({ items: result.rows.map(mapPesertaSubmission) });
    }),
  );

  const pengajuanSchema = z.object({
    kategori_id: z.string().uuid('Kategori beasiswa wajib dipilih.'),
    negara_mitra_id: z.string().uuid('Negara mitra wajib dipilih.'),
    tahun_anggaran: z.coerce.number().int().min(2020).max(2100).optional(),
    nomor_surat: z.string().trim().min(1, 'Nomor surat pengantar wajib diisi.').max(120),
    tanggal_surat: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal surat harus YYYY-MM-DD.'),
    perihal: z.string().trim().min(1, 'Perihal pengajuan wajib diisi.').max(255),
    instansi_pengusul: z.string().trim().min(1, 'Asal instansi wajib diisi.').max(180),
    nama_peserta: z.string().trim().min(1, 'Nama lengkap peserta wajib diisi.').max(150),
    nip_peserta: z.string().trim().regex(/^[0-9]{18}$/, 'NIP harus tepat 18 digit angka.'),
    data_tambahan_json: z.string().optional(),
  });

  function parseExtraData(raw: string | undefined): Record<string, string> {
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const clean: Record<string, string> = {};
      for (const [key, val] of Object.entries(parsed)) {
        if (typeof val === 'string' && val.trim().length > 0) {
          clean[key.slice(0, 60)] = val.trim().slice(0, 500);
        }
      }
      return clean;
    } catch {
      return {};
    }
  }

  function wrapPdfUpload(): RequestHandler {
    const uploader = createPdfUploadMiddleware(config);
    return (req, res, next) => {
      uploader(req, res, (err: unknown) => {
        if (!err) {
          next();
          return;
        }
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          next(new AppError(413, 'FILE_TOO_LARGE', 'Ukuran berkas PDF maksimal 10 MB.'));
          return;
        }
        next(err);
      });
    };
  }

  router.post(
    '/pengajuan',
    ...pesertaOnly,
    wrapPdfUpload(),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const uploadedFile = req.file;

      let pdfMeta: Awaited<ReturnType<typeof inspectAndValidatePdf>> | null = null;
      try {
        const rawPayload = pengajuanSchema.parse(req.body);
        const payload = {
          ...rawPayload,
          tahun_anggaran: rawPayload.tahun_anggaran ?? getCurrentYear(),
        };
        if (!uploadedFile) {
          throw new AppError(400, 'PDF_REQUIRED', 'Berkas bundel PDF persyaratan wajib diunggah.');
        }
        pdfMeta = await inspectAndValidatePdf(uploadedFile, activeConfig.maxPdfBytes);
        const extraData = parseExtraData(payload.data_tambahan_json);
        const nomorSuratNorm = normalizeNomorSurat(payload.nomor_surat);
        const newId = randomUUID();

        const created = await db.transaction(async (tx) => {
          // Strict rule: 1 category per tahun anggaran, and DITOLAK remains locked!
          const existingLock = await tx.query<{
            id: string;
            status_alur: StatusAlur;
            kategori_nama: string;
          }>(
            `SELECT n.id, n.status_alur, k.nama_program AS kategori_nama
             FROM nominasi n
             INNER JOIN kategori k ON k.id = n.kategori_id
             WHERE n.deleted_at IS NULL
               AND n.tahun_anggaran = $1
               AND n.status_alur <> 'DIBATALKAN'
               AND (n.peserta_user_id = $2 OR n.nip_peserta = $3)
             LIMIT 1`,
            [payload.tahun_anggaran, actor.id, payload.nip_peserta],
          );

          if (existingLock.rows[0]) {
            const locked = existingLock.rows[0];
            const msg =
              locked.status_alur === 'DITOLAK'
                ? `Anda sudah pernah ditolak pada kategori ${locked.kategori_nama} untuk tahun anggaran ${payload.tahun_anggaran} dan tidak dapat mendaftar ulang ke kategori lain di tahun yang sama.`
                : `Anda sudah terdaftar pada kategori ${locked.kategori_nama} untuk tahun anggaran ${payload.tahun_anggaran}. Setiap peserta hanya dapat mendaftar pada 1 kategori per tahun anggaran.`;
            throw new AppError(409, 'PESERTA_CATEGORY_LOCKED', msg);
          }

          await tx.query(
            `INSERT INTO nominasi (
               id, nomor_surat, nomor_surat_norm, tanggal_surat, tahun_anggaran,
               perihal, instansi_pengusul, nama_peserta, nip_peserta, jabatan_peserta,
               kategori_id, negara_mitra_id, pdf_original_name, pdf_storage_key,
               pdf_size_bytes, pdf_sha256, status_alur, disposisi_status,
               created_by, peserta_user_id, data_tambahan_json
             ) VALUES (
               $1, $2, $3, $4::date, $5,
               $6, $7, $8, $9, $10,
               $11, $12, $13, $14,
               $15, $16, 'TERDAFTAR', 'BELUM',
               $17, $17, $18::jsonb
             )`,
            [
              newId,
              payload.nomor_surat,
              nomorSuratNorm,
              payload.tanggal_surat,
              payload.tahun_anggaran,
              payload.perihal,
              payload.instansi_pengusul,
              payload.nama_peserta,
              payload.nip_peserta,
              'Peserta ASN',
              payload.kategori_id,
              payload.negara_mitra_id,
              pdfMeta!.originalName,
              pdfMeta!.storageKey,
              pdfMeta!.sizeBytes,
              pdfMeta!.sha256,
              actor.id,
              JSON.stringify(extraData),
            ],
          );

          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: actor.id,
            actorRole: 'PESERTA',
            action: 'PESERTA_PENGAJUAN_CREATED',
            entityType: 'nominasi',
            entityId: newId,
            summary: `Pengajuan mandiri peserta ${payload.nomor_surat} (${maskNipOfficer(payload.nip_peserta)})`,
            details: {
              tahun_anggaran: payload.tahun_anggaran,
              kategori_id: payload.kategori_id,
              nip_masked: maskNipOfficer(payload.nip_peserta),
            },
          });

          await createNotificationsForRoles(tx, ['VERIFIKATOR'], {
            title: 'Pengajuan Baru dari Peserta',
            message: `Berkas ${payload.nomor_surat} (${payload.instansi_pengusul}) menunggu verifikasi kelengkapan 5 syarat.`,
            category: 'PENGAJUAN',
            linkPath: '/app/nominasi',
          });

          await createNotificationForUser(tx, actor.id, {
            title: 'Pengajuan Beasiswa Diterima',
            message: `Berkas ${payload.nomor_surat} berhasil terdaftar pada Tahap 01 dan diteruskan ke Tim Verifikator.`,
            category: 'PENGAJUAN',
            linkPath: '/peserta/tracking',
          });

          const rowRes = await tx.query<PesertaNominasiRow>(
            `${PESERTA_NOMINASI_SQL} WHERE n.id = $1 LIMIT 1`,
            [newId],
          );
          return mapPesertaSubmission(rowRes.rows[0]);
        });

        res.status(201).json(created);
      } catch (err) {
        if (pdfMeta) {
          await deletePdfByKeyQuietly(activeConfig.uploadDir, pdfMeta.storageKey);
        } else if (uploadedFile?.path) {
          await deletePdfFileQuietly(uploadedFile.path);
        }
        throw err;
      }
    }),
  );

  router.put(
    '/pengajuan/:id/revisi',
    ...pesertaOnly,
    wrapPdfUpload(),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const { id } = z.object({ id: z.string().uuid('ID pengajuan tidak valid.') }).parse(req.params);
      const uploadedFile = req.file;

      let pdfMeta: Awaited<ReturnType<typeof inspectAndValidatePdf>> | null = null;
      let oldPdfKey: string | null = null;

      try {
        if (!uploadedFile) {
          throw new AppError(400, 'PDF_REQUIRED', 'Berkas PDF revisi wajib diunggah.');
        }
        pdfMeta = await inspectAndValidatePdf(uploadedFile, activeConfig.maxPdfBytes);

        const updated = await db.transaction(async (tx) => {
          const prevRes = await tx.query<{
            id: string;
            nomor_surat: string;
            status_alur: StatusAlur;
            pdf_storage_key: string;
          }>(
            `SELECT id, nomor_surat, status_alur, pdf_storage_key
             FROM nominasi
             WHERE id = $1 AND peserta_user_id = $2 AND deleted_at IS NULL
             LIMIT 1`,
            [id, actor.id],
          );
          const prev = prevRes.rows[0];
          if (!prev) {
            throw new AppError(404, 'NOT_FOUND', 'Pengajuan tidak ditemukan.');
          }
          if (prev.status_alur !== 'PERLU_REVISI') {
            throw new AppError(
              409,
              'INVALID_STATUS',
              'Unggah revisi hanya diperbolehkan saat status berkas PERLU_REVISI.',
            );
          }
          oldPdfKey = prev.pdf_storage_key;

          await tx.query(
            `UPDATE nominasi
             SET pdf_original_name = $2,
                 pdf_storage_key = $3,
                 pdf_size_bytes = $4,
                 pdf_sha256 = $5,
                 pdf_version = pdf_version + 1,
                 status_alur = 'TERDAFTAR',
                 catatan_revisi_publik = NULL,
                 updated_at = NOW()
             WHERE id = $1`,
            [id, pdfMeta!.originalName, pdfMeta!.storageKey, pdfMeta!.sizeBytes, pdfMeta!.sha256],
          );

          await createNotificationsForRoles(tx, ['VERIFIKATOR'], {
            title: 'Berkas Revisi Masuk dari Peserta',
            message: `Peserta telah mengunggah PDF revisi untuk berkas ${prev.nomor_surat}.`,
            category: 'REVISI',
            linkPath: '/app/nominasi',
          });

          const rowRes = await tx.query<PesertaNominasiRow>(
            `${PESERTA_NOMINASI_SQL} WHERE n.id = $1 LIMIT 1`,
            [id],
          );
          return mapPesertaSubmission(rowRes.rows[0]);
        });

        if (oldPdfKey) {
          await deletePdfByKeyQuietly(activeConfig.uploadDir, oldPdfKey);
        }

        res.status(200).json(updated);
      } catch (err) {
        if (pdfMeta) {
          await deletePdfByKeyQuietly(activeConfig.uploadDir, pdfMeta.storageKey);
        } else if (uploadedFile?.path) {
          await deletePdfFileQuietly(uploadedFile.path);
        }
        throw err;
      }
    }),
  );

  return router;
}
