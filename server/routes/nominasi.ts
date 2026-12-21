import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import {
  CHECKLIST_KEYS,
  INTERNAL_ROLE_CODES,
} from '../../shared/constants';
import { canTransition } from '../../shared/fsm';
import { maskNipOfficer, normalizeNomorSurat } from '../../shared/privacy';
import type {
  AgencySummaryItem,
  ChecklistSyarat,
  DisposisiStatus,
  NominasiDTO,
  StatusAlur,
} from '../../shared/types';
import type { AppConfig } from '../config';
import type { DbAdapter, DbExecutor } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler, recordQueryTimingHeader } from '../middleware/security';
import { recordAuditLog } from '../services/audit';
import { buildAgencyCsv } from '../services/csvExport';
import { EndorsementService } from '../services/endorsement';
import {
  createNotificationForUser,
  createNotificationsForRoles,
} from '../services/notifications';
import { verifyPassword } from '../services/password';
import {
  createPdfUploadMiddleware,
  deletePdfByKeyQuietly,
  deletePdfFileQuietly,
  inspectAndValidatePdf,
  resolveSafePdfPath,
  type StoredPdfMetadata,
} from '../services/pdfStorage';

import {
  ALL_FALSE_CHECKLIST,
  checkDuplicateSchema,
  createNominasiSchema,
  deleteNominasiSchema,
  disposeNominasiSchema,
  endorseNominasiSchema,
  listQuerySchema,
  mapNominasiRow,
  Mov3DuplicateError,
  NOMINASI_SELECT_SQL,
  nominasiFilterSchema,
  normalizeChecklist,
  normalizeDataTambahan,
  updateNominasiSchema,
  uuidParamSchema,
  verifyNominasiSchema,
  type HardConflictMatch,
  type NominasiRow,
  type SoftDuplicateMatchDTO,
} from './nominasiShared';

async function fetchNominasiRowById(
  executor: DbExecutor,
  id: string,
  includeDeleted = false,
): Promise<NominasiRow | null> {
  const deletedClause = includeDeleted ? '' : 'AND n.deleted_at IS NULL';
  const res = await executor.query<NominasiRow>(
    `${NOMINASI_SELECT_SQL} WHERE n.id = $1 ${deletedClause} LIMIT 1`,
    [id],
  );
  return res.rows[0] ?? null;
}

async function detectHardConflict(
  executor: DbExecutor,
  params: {
    nomorSuratNorm?: string;
    nipPeserta?: string;
    kategoriId?: string;
    tahunAnggaran?: number;
    excludeId?: string;
  },
): Promise<HardConflictMatch | null> {
  const excludeId = params.excludeId ?? null;

  if (params.nomorSuratNorm && params.nipPeserta) {
    const suratNipRes = await executor.query<{ id: string; nomor_surat: string }>(
      `SELECT id, nomor_surat
       FROM nominasi
       WHERE deleted_at IS NULL
         AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN')
         AND nomor_surat_norm = $1
         AND nip_peserta = $2
         AND ($3::uuid IS NULL OR id <> $3)
       LIMIT 1`,
      [params.nomorSuratNorm, params.nipPeserta, excludeId],
    );

    const existing = suratNipRes.rows[0];
    if (existing) {
      return {
        code: 'DUPLICATE_SURAT_NIP',
        message:
          'Nominasi ditolak (MOV-3): kombinasi Nomor Surat Pengantar dan NIP peserta sudah terdaftar aktif.',
        existing_id: existing.id,
        nomor_surat: existing.nomor_surat,
      };
    }
  }

  if (params.nipPeserta && params.kategoriId && params.tahunAnggaran !== undefined) {
    const nipKatTahunRes = await executor.query<{ id: string; nomor_surat: string }>(
      `SELECT id, nomor_surat
       FROM nominasi
       WHERE deleted_at IS NULL
         AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN')
         AND nip_peserta = $1
         AND kategori_id = $2
         AND tahun_anggaran = $3
         AND ($4::uuid IS NULL OR id <> $4)
       LIMIT 1`,
      [params.nipPeserta, params.kategoriId, params.tahunAnggaran, excludeId],
    );

    const existing = nipKatTahunRes.rows[0];
    if (existing) {
      return {
        code: 'DUPLICATE_NIP_PROGRAM_YEAR',
        message:
          'Nominasi ditolak (MOV-3): NIP peserta sudah memiliki nominasi aktif pada kategori dan tahun anggaran yang sama.',
        existing_id: existing.id,
        nomor_surat: existing.nomor_surat,
      };
    }
  }

  return null;
}

async function findSoftDuplicateMatches(
  executor: DbExecutor,
  params: {
    namaPeserta: string;
    instansiPengusul: string;
    tahunAnggaran: number;
    nipPeserta?: string;
    excludeId?: string;
  },
): Promise<SoftDuplicateMatchDTO[]> {
  const res = await executor.query<{
    id: string;
    nomor_surat: string;
    nama_peserta: string;
    nip_peserta: string;
    instansi_pengusul: string;
    tahun_anggaran: number;
    status_alur: StatusAlur;
    kategori_nama: string;
  }>(
    `SELECT
       n.id,
       n.nomor_surat,
       n.nama_peserta,
       n.nip_peserta,
       n.instansi_pengusul,
       n.tahun_anggaran,
       n.status_alur,
       k.nama_program AS kategori_nama
     FROM nominasi n
     INNER JOIN kategori k ON k.id = n.kategori_id
     WHERE n.deleted_at IS NULL
       AND n.status_alur NOT IN ('DITOLAK', 'DIBATALKAN')
       AND LOWER(TRIM(n.nama_peserta)) = LOWER(TRIM($1))
       AND LOWER(TRIM(n.instansi_pengusul)) = LOWER(TRIM($2))
       AND n.tahun_anggaran = $3
       AND ($4::text IS NULL OR n.nip_peserta <> $4)
       AND ($5::uuid IS NULL OR n.id <> $5)
     ORDER BY n.updated_at DESC
     LIMIT 5`,
    [
      params.namaPeserta,
      params.instansiPengusul,
      params.tahunAnggaran,
      params.nipPeserta ?? null,
      params.excludeId ?? null,
    ],
  );

  return res.rows.map((row) => ({
    id: row.id,
    nomor_surat: row.nomor_surat,
    nama_peserta: row.nama_peserta,
    nip_peserta_masked: maskNipOfficer(row.nip_peserta),
    instansi_pengusul: row.instansi_pengusul,
    tahun_anggaran: Number(row.tahun_anggaran),
    status_alur: row.status_alur,
    kategori_nama: row.kategori_nama,
  }));
}

function extractPgUniqueInfo(err: unknown): { code?: string; constraint?: string; message: string } {
  if (typeof err !== 'object' || err === null) {
    return { message: String(err) };
  }
  const obj = err as { code?: unknown; constraint?: unknown; message?: unknown; cause?: unknown };
  if (typeof obj.code === 'string') {
    return {
      code: obj.code,
      constraint: typeof obj.constraint === 'string' ? obj.constraint : undefined,
      message: typeof obj.message === 'string' ? obj.message : '',
    };
  }
  if (obj.cause !== undefined) {
    return extractPgUniqueInfo(obj.cause);
  }
  return { message: typeof obj.message === 'string' ? obj.message : '' };
}

function isPengesahanUniqueCollision(err: unknown): boolean {
  const info = extractPgUniqueInfo(err);
  if (info.code !== '23505') return false;
  const combined = `${info.constraint ?? ''} ${info.message}`;
  return (
    combined.includes('pengesahan_nomor') ||
    combined.includes('nominasi_pengesahan_nomor_key')
  );
}

function classifyPg23505(err: unknown): Mov3DuplicateError | null {
  const info = extractPgUniqueInfo(err);
  if (info.code !== '23505') return null;

  const combined = `${info.constraint ?? ''} ${info.message}`;
  if (combined.includes('uq_nominasi_surat_nip_aktif')) {
    return new Mov3DuplicateError(
      'DUPLICATE_SURAT_NIP',
      'Nominasi ditolak (MOV-3): kombinasi Nomor Surat Pengantar dan NIP peserta sudah terdaftar aktif.',
      'constraint-uq_nominasi_surat_nip_aktif',
      '',
    );
  }
  if (combined.includes('uq_nominasi_nip_kategori_tahun_aktif')) {
    return new Mov3DuplicateError(
      'DUPLICATE_NIP_PROGRAM_YEAR',
      'Nominasi ditolak (MOV-3): NIP peserta sudah memiliki nominasi aktif pada kategori dan tahun anggaran yang sama.',
      'constraint-uq_nominasi_nip_kategori_tahun_aktif',
      '',
    );
  }
  return null;
}

async function recordDuplicateBlockedAudit(
  db: DbAdapter,
  params: {
    correlationId?: string;
    actorId: string;
    actorRole: string;
    error: Mov3DuplicateError;
    nomorSuratNorm: string;
    nipPeserta: string;
    kategoriId: string;
    tahunAnggaran: number;
    targetId?: string;
  },
): Promise<void> {
  const maskedNip = maskNipOfficer(params.nipPeserta);
  await recordAuditLog(db, {
    correlationId: params.correlationId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: 'DUPLICATE_BLOCKED',
    entityType: 'nominasi',
    entityId: params.targetId ?? params.error.existingId,
    summary: `Blokir duplikasi MOV-3 (${params.error.code}) untuk surat ${params.nomorSuratNorm} NIP ${maskedNip}`,
    details: {
      duplicate_code: params.error.code,
      existing_id: params.error.existingId,
      nomor_surat_norm: params.nomorSuratNorm,
      nip_peserta_masked: maskedNip,
      kategori_id: params.kategoriId,
      tahun_anggaran: params.tahunAnggaran,
    },
  });
}

async function assertReferenceEntitiesActive(
  tx: DbExecutor,
  kategoriId: string,
  negaraMitraId: string,
  checkKategori: boolean,
  checkNegara: boolean,
): Promise<void> {
  if (checkKategori) {
    const katRes = await tx.query<{ id: string }>(
      'SELECT id FROM kategori WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [kategoriId],
    );
    if (!katRes.rows[0]) {
      throw new AppError(422, 'INVALID_KATEGORI', 'Kategori beasiswa tidak ditemukan atau tidak aktif.');
    }
  }
  if (checkNegara) {
    const negRes = await tx.query<{ id: string }>(
      'SELECT id FROM negara_mitra WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [negaraMitraId],
    );
    if (!negRes.rows[0]) {
      throw new AppError(422, 'INVALID_NEGARA_MITRA', 'Negara mitra tidak ditemukan atau tidak aktif.');
    }
  }
}

type NominasiFilters = z.infer<typeof nominasiFilterSchema>;

function buildNominasiFilterWhere(filters: NominasiFilters): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = ['n.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (filters.q) {
    params.push(`%${filters.q}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(n.nomor_surat ILIKE ${p} OR n.nama_peserta ILIKE ${p} OR n.nip_peserta ILIKE ${p} OR n.perihal ILIKE ${p} OR n.instansi_pengusul ILIKE ${p})`,
    );
  }

  if (filters.status_alur) {
    params.push(filters.status_alur);
    conditions.push(`n.status_alur = $${params.length}`);
  }

  if (filters.disposisi_status) {
    params.push(filters.disposisi_status);
    conditions.push(`n.disposisi_status = $${params.length}`);
  }

  if (filters.kategori_id) {
    params.push(filters.kategori_id);
    conditions.push(`n.kategori_id = $${params.length}`);
  }

  if (filters.negara_mitra_id) {
    params.push(filters.negara_mitra_id);
    conditions.push(`n.negara_mitra_id = $${params.length}`);
  }

  if (filters.tahun_anggaran !== undefined) {
    params.push(filters.tahun_anggaran);
    conditions.push(`n.tahun_anggaran = $${params.length}`);
  }

  const instansiFilter = filters.instansi_pengusul || filters.instansi;
  if (instansiFilter) {
    params.push(instansiFilter);
    conditions.push(`LOWER(TRIM(n.instansi_pengusul)) = LOWER(TRIM($${params.length}))`);
  }

  return {
    whereSql: `WHERE ${conditions.join(' AND ')}`,
    params,
  };
}

type DisposeOperation = 'ASSIGN_PIC' | 'DIPROSES' | 'SELESAI' | 'RETURN_TO_REVISION' | 'DITOLAK';

function resolveDisposeOperation(payload: z.infer<typeof disposeNominasiSchema>): DisposeOperation {
  const candidates = new Set<DisposeOperation>();

  if (payload.action === 'ASSIGN_PIC') candidates.add('ASSIGN_PIC');
  if (payload.action === 'START_PROCESS') candidates.add('DIPROSES');
  if (payload.action === 'COMPLETE_DISPOSITION') candidates.add('SELESAI');
  if (payload.action === 'RETURN_TO_REVISION') candidates.add('RETURN_TO_REVISION');
  if (payload.action === 'DITOLAK') candidates.add('DITOLAK');

  if (payload.target_status === 'DISPOSISI_BARU') candidates.add('ASSIGN_PIC');
  if (payload.target_status === 'DISPOSISI_DIPROSES' && payload.disposisi_status !== 'SELESAI') {
    candidates.add('DIPROSES');
  }
  if (payload.target_status === 'PERLU_REVISI') candidates.add('RETURN_TO_REVISION');
  if (payload.target_status === 'DITOLAK') candidates.add('DITOLAK');

  if (payload.disposisi_status === 'BARU') candidates.add('ASSIGN_PIC');
  if (payload.disposisi_status === 'DIPROSES') candidates.add('DIPROSES');
  if (payload.disposisi_status === 'SELESAI') candidates.add('SELESAI');

  if (
    candidates.size === 0 &&
    (payload.pic_user_id !== undefined || payload.instruksi_disposisi !== undefined)
  ) {
    candidates.add('ASSIGN_PIC');
  }

  if (candidates.size !== 1) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Kombinasi aksi atau status disposisi tidak valid.',
    );
  }

  return Array.from(candidates)[0];
}

function buildContentDispositionHeader(
  disposition: 'inline' | 'attachment',
  filename: string,
  fallback = 'dokumen.pdf',
): string {
  const cleanName = filename.replace(/[\x00-\x1F\x7F]/g, '').trim() || fallback;
  const asciiFallback =
    cleanName.replace(/[^\x20-\x7E]|["\\;/]/g, '_').trim() || fallback;
  const encodedUtf8 = encodeURIComponent(cleanName).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

export function createNominasiRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();
  const uploadSinglePdf = createPdfUploadMiddleware(config);
  const endorsementService = new EndorsementService();

  // =========================================================================
  // STATIC ROUTES MUST BE REGISTERED BEFORE ANY PARAMETERIZED /:id ROUTES
  // (Reserve space here for Task 6 /export-csv and Task 7 /agencies-summary)
  // =========================================================================

  router.get(
    '/queue',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const actor = req.authUser!;
      let whereClause = 'WHERE n.deleted_at IS NULL';
      const params: unknown[] = [];
      let orderClause = 'ORDER BY n.updated_at DESC, n.id ASC';

      if (actor.role === 'VERIFIKATOR') {
        params.push(actor.id);
        whereClause += `
          AND (
            n.status_alur IN ('TERDAFTAR', 'PERLU_REVISI')
            OR (n.disposisi_status IN ('BARU', 'DIPROSES') AND n.pic_user_id = $1)
          )`;
        orderClause = `
          ORDER BY
            CASE
              WHEN n.status_alur = 'PERLU_REVISI' THEN 0
              WHEN n.status_alur = 'TERDAFTAR' THEN 1
              ELSE 2
            END ASC,
            n.updated_at DESC,
            n.id ASC`;
      } else if (actor.role === 'PIMPINAN') {
        whereClause += `
          AND (
            n.status_alur = 'TERVERIFIKASI'
            OR (n.status_alur = 'DISPOSISI_DIPROSES' AND n.disposisi_status = 'SELESAI')
          )`;
        orderClause = `
          ORDER BY
            CASE
              WHEN n.status_alur = 'DISPOSISI_DIPROSES' AND n.disposisi_status = 'SELESAI' THEN 0
              ELSE 1
            END ASC,
            n.updated_at DESC,
            n.id ASC`;
      }

      const rowsRes = await db.query<NominasiRow>(
        `${NOMINASI_SELECT_SQL}
         ${whereClause}
         ${orderClause}
         LIMIT 8`,
        params,
      );

      const items = rowsRes.rows.map((row) =>
        mapNominasiRow(row, actor.role === 'VERIFIKATOR'),
      );
      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi/queue');
      res.status(200).json({ items });
    }),
  );

  router.get(
    '/export-csv',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const actor = req.authUser!;
      const filters = nominasiFilterSchema.parse(req.query);
      const effectiveInstansi = filters.instansi_pengusul || filters.instansi;
      const { whereSql, params } = buildNominasiFilterWhere(filters);

      const dtos = await db.transaction(async (tx) => {
        const rowsRes = await tx.query<NominasiRow>(
          `${NOMINASI_SELECT_SQL}
           ${whereSql}
           ORDER BY n.instansi_pengusul ASC, n.created_at DESC, n.id ASC`,
          params,
        );
        const mapped = rowsRes.rows.map((row) => mapNominasiRow(row, false));

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CSV_EXPORTED',
          entityType: 'nominasi',
          entityId: effectiveInstansi ?? 'ALL',
          summary: effectiveInstansi
            ? `Mengekspor CSV nominasi instansi ${effectiveInstansi} (${mapped.length} baris)`
            : `Mengekspor CSV nominasi seluruh instansi (${mapped.length} baris)`,
          details: {
            instansi_pengusul: effectiveInstansi ?? 'ALL',
            row_count: mapped.length,
            status_alur: filters.status_alur ?? null,
            disposisi_status: filters.disposisi_status ?? null,
            tahun_anggaran: filters.tahun_anggaran ?? null,
          },
        });

        return mapped;
      });

      const csvContent = buildAgencyCsv(dtos);
      const agencySlug = effectiveInstansi
        ? effectiveInstansi
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 60) || 'instansi'
        : 'semua-instansi';
      const dateStamp = new Date().toISOString().slice(0, 10);
      const safeFilename = `nominasi-ktln-${agencySlug}-${dateStamp}.csv`;

      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi/export-csv');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader('attachment', safeFilename, 'nominasi-ktln.csv'),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(csvContent);
    }),
  );

  router.get(
    '/agencies-summary',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const filters = nominasiFilterSchema.parse(req.query);
      const { whereSql, params } = buildNominasiFilterWhere(filters);

      const summaryRes = await db.query<{
        instansi_pengusul: string;
        total: number;
        terdaftar: number;
        perlu_revisi: number;
        terverifikasi: number;
        disposisi: number;
        disahkan: number;
        ditolak: number;
      }>(
        `SELECT
           n.instansi_pengusul,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE n.status_alur = 'TERDAFTAR')::int AS terdaftar,
           COUNT(*) FILTER (WHERE n.status_alur = 'PERLU_REVISI')::int AS perlu_revisi,
           COUNT(*) FILTER (WHERE n.status_alur = 'TERVERIFIKASI')::int AS terverifikasi,
           COUNT(*) FILTER (WHERE n.status_alur IN ('DISPOSISI_BARU', 'DISPOSISI_DIPROSES'))::int AS disposisi,
           COUNT(*) FILTER (WHERE n.status_alur = 'DISAHKAN')::int AS disahkan,
           COUNT(*) FILTER (WHERE n.status_alur = 'DITOLAK')::int AS ditolak
         FROM nominasi n
         ${whereSql}
         GROUP BY n.instansi_pengusul
         ORDER BY total DESC, n.instansi_pengusul ASC`,
        params,
      );

      const items: AgencySummaryItem[] = summaryRes.rows.map((row) => ({
        instansi_pengusul: row.instansi_pengusul,
        total: Number(row.total),
        terdaftar: Number(row.terdaftar),
        perlu_revisi: Number(row.perlu_revisi),
        terverifikasi: Number(row.terverifikasi),
        disposisi: Number(row.disposisi),
        disahkan: Number(row.disahkan),
        ditolak: Number(row.ditolak),
      }));

      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi/agencies-summary');
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/check-duplicate',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const payload = checkDuplicateSchema.parse(req.body ?? {});
      const nomorSuratNorm = payload.nomor_surat
        ? normalizeNomorSurat(payload.nomor_surat)
        : undefined;

      const hardConflict = await detectHardConflict(db, {
        nomorSuratNorm,
        nipPeserta: payload.nip_peserta,
        kategoriId: payload.kategori_id,
        tahunAnggaran: payload.tahun_anggaran,
        excludeId: payload.exclude_id,
      });

      let matches: SoftDuplicateMatchDTO[] = [];
      if (
        payload.nama_peserta &&
        payload.instansi_pengusul &&
        payload.tahun_anggaran !== undefined
      ) {
        matches = await findSoftDuplicateMatches(db, {
          namaPeserta: payload.nama_peserta,
          instansiPengusul: payload.instansi_pengusul,
          tahunAnggaran: payload.tahun_anggaran,
          nipPeserta: payload.nip_peserta,
          excludeId: payload.exclude_id,
        });
      }

      res.status(200).json({
        has_soft_duplicate: matches.length > 0,
        hard_conflict: hardConflict,
        matches,
      });
    }),
  );

  router.get(
    '/',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const query = listQuerySchema.parse(req.query);
      const offset = (query.page - 1) * query.limit;
      const { whereSql, params } = buildNominasiFilterWhere(query);

      const countRes = await db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM nominasi n ${whereSql}`,
        params,
      );
      const total = Number(countRes.rows[0]?.total ?? 0);

      const listParams = [...params, query.limit, offset];
      const limitParam = `$${listParams.length - 1}`;
      const offsetParam = `$${listParams.length}`;

      const rowsRes = await db.query<NominasiRow>(
        `${NOMINASI_SELECT_SQL}
         ${whereSql}
         ORDER BY n.created_at DESC, n.id ASC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        listParams,
      );

      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi');
      res.status(200).json({
        items: rowsRes.rows.map((row) => mapNominasiRow(row, false)),
        total,
        page: query.page,
        limit: query.limit,
      });
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    uploadSinglePdf,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const uploadedFile = req.file;
      let storedPdf: StoredPdfMetadata | null = null;

      try {
        if (!uploadedFile) {
          throw new AppError(422, 'PDF_REQUIRED', 'Berkas PDF nominasi wajib dilampirkan.');
        }

        storedPdf = await inspectAndValidatePdf(uploadedFile, activeConfig.maxPdfBytes);
        const payload = createNominasiSchema.parse(req.body ?? {});
        const nomorSuratNorm = normalizeNomorSurat(payload.nomor_surat);
        const dataTambahan = normalizeDataTambahan(payload.data_tambahan_json);
        const newId = randomUUID();

        let createdDto: NominasiDTO;
        try {
          createdDto = await db.transaction(async (tx) => {
            await assertReferenceEntitiesActive(
              tx,
              payload.kategori_id,
              payload.negara_mitra_id,
              true,
              true,
            );

            const hardConflict = await detectHardConflict(tx, {
              nomorSuratNorm,
              nipPeserta: payload.nip_peserta,
              kategoriId: payload.kategori_id,
              tahunAnggaran: payload.tahun_anggaran,
            });
            if (hardConflict) {
              throw new Mov3DuplicateError(
                hardConflict.code,
                hardConflict.message,
                hardConflict.existing_id,
                hardConflict.nomor_surat,
              );
            }

            const softMatches = await findSoftDuplicateMatches(tx, {
              namaPeserta: payload.nama_peserta,
              instansiPengusul: payload.instansi_pengusul,
              tahunAnggaran: payload.tahun_anggaran,
              nipPeserta: payload.nip_peserta,
            });

            if (softMatches.length > 0 && !payload.confirm_soft_duplicate) {
              throw new AppError(
                409,
                'SOFT_DUPLICATE_WARNING',
                'Ditemukan nominasi aktif dengan nama peserta, instansi pengusul, dan tahun anggaran yang sama pada NIP berbeda. Konfirmasi untuk melanjutkan.',
                { matches: softMatches },
              );
            }

            await tx.query(
              `INSERT INTO nominasi (
                 id, nomor_surat, nomor_surat_norm, tanggal_surat, tahun_anggaran,
                 perihal, instansi_pengusul, nama_peserta, nip_peserta, jabatan_peserta,
                 kategori_id, negara_mitra_id,
                 pdf_original_name, pdf_storage_key, pdf_size_bytes, pdf_sha256, pdf_version,
                 status_alur, checklist_syarat, disposisi_status, data_tambahan_json, created_by, row_version
               ) VALUES (
                 $1, $2, $3, $4::date, $5,
                 $6, $7, $8, $9, $10,
                 $11, $12,
                 $13, $14, $15, $16, 1,
                 'TERDAFTAR', $17::jsonb, 'BELUM', $18::jsonb, $19, 1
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
                payload.jabatan_peserta,
                payload.kategori_id,
                payload.negara_mitra_id,
                storedPdf!.originalName,
                storedPdf!.storageKey,
                storedPdf!.sizeBytes,
                storedPdf!.sha256,
                JSON.stringify(ALL_FALSE_CHECKLIST),
                JSON.stringify(dataTambahan),
                actor.id,
              ],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_CREATED',
              entityType: 'nominasi',
              entityId: newId,
              summary: `Mencatat nominasi ${nomorSuratNorm} atas nama ${payload.nama_peserta}`,
              details: {
                nomor_surat_norm: nomorSuratNorm,
                nip_peserta_masked: maskNipOfficer(payload.nip_peserta),
                kategori_id: payload.kategori_id,
                negara_mitra_id: payload.negara_mitra_id,
                tahun_anggaran: payload.tahun_anggaran,
                pdf_sha256: storedPdf!.sha256,
              },
            });

            if (softMatches.length > 0 && payload.confirm_soft_duplicate) {
              await recordAuditLog(tx, {
                correlationId: req.correlationId,
                actorId: actor.id,
                actorRole: actor.role,
                action: 'SOFT_DUPLICATE_OVERRIDDEN',
                entityType: 'nominasi',
                entityId: newId,
                summary: `Konfirmasi lanjut peringatan lunak duplikat untuk ${payload.nama_peserta} (${payload.instansi_pengusul}, ${payload.tahun_anggaran})`,
                details: {
                  matched_ids: softMatches.map((m) => m.id),
                  nip_peserta_masked: maskNipOfficer(payload.nip_peserta),
                },
              });
            }

            const createdRow = await fetchNominasiRowById(tx, newId);
            if (!createdRow) {
              throw new Error('Failed to load newly created nominasi row');
            }
            return mapNominasiRow(createdRow, true);
          });
        } catch (err) {
          const dupErr = err instanceof Mov3DuplicateError ? err : classifyPg23505(err);
          if (dupErr) {
            await recordDuplicateBlockedAudit(db, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              error: dupErr,
              nomorSuratNorm,
              nipPeserta: payload.nip_peserta,
              kategoriId: payload.kategori_id,
              tahunAnggaran: payload.tahun_anggaran,
            });
            throw new AppError(409, dupErr.code, dupErr.message, {
              existing_id: dupErr.existingId,
            });
          }
          throw err;
        }

        res.status(201).json(createdDto);
      } catch (err) {
        await deletePdfFileQuietly(uploadedFile?.path);
        throw err;
      }
    }),
  );

  // =========================================================================
  // PARAMETERIZED /:id ROUTES
  // =========================================================================

  router.get(
    '/:id',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const { id } = uuidParamSchema.parse(req.params);
      const row = await fetchNominasiRowById(db, id);
      if (!row) {
        throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
      }

      const includeRawNip = req.authUser!.role === 'VERIFIKATOR';
      res.status(200).json(mapNominasiRow(row, includeRawNip));
    }),
  );

  router.put(
    '/:id',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    uploadSinglePdf,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const uploadedFile = req.file;

      try {
        const { id } = uuidParamSchema.parse(req.params);
        const storedPdf = uploadedFile
          ? await inspectAndValidatePdf(uploadedFile, activeConfig.maxPdfBytes)
          : null;
        const payload = updateNominasiSchema.parse(req.body ?? {});

        let oldPdfKeyToDelete: string | null = null;
        let auditNip = '';
        let auditNomorNorm = '';
        let auditKategoriId = '';
        let auditTahun = 0;

        let updatedDto: NominasiDTO;
        try {
          updatedDto = await db.transaction(async (tx) => {
            const lockRes = await tx.query<{
              id: string;
              status_alur: StatusAlur;
              row_version: number;
              pdf_storage_key: string;
              pdf_original_name: string;
              pdf_size_bytes: number;
              pdf_sha256: string;
              pdf_version: number;
              checklist_syarat: Partial<ChecklistSyarat> | null;
              nomor_surat: string;
              tanggal_surat: string;
              tahun_anggaran: number;
              perihal: string;
              instansi_pengusul: string;
              nama_peserta: string;
              nip_peserta: string;
              jabatan_peserta: string;
              kategori_id: string;
              negara_mitra_id: string;
              data_tambahan_json: Record<string, string> | string | null;
            }>(
              `SELECT
                 id, status_alur, row_version,
                 pdf_storage_key, pdf_original_name, pdf_size_bytes, pdf_sha256, pdf_version,
                 checklist_syarat,
                 nomor_surat, TO_CHAR(tanggal_surat, 'YYYY-MM-DD') AS tanggal_surat,
                 tahun_anggaran, perihal, instansi_pengusul, nama_peserta,
                 nip_peserta, jabatan_peserta, kategori_id, negara_mitra_id,
                 data_tambahan_json
               FROM nominasi
               WHERE id = $1 AND deleted_at IS NULL
               FOR UPDATE`,
              [id],
            );

            const existing = lockRes.rows[0];
            if (!existing) {
              throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
            }

            if (existing.status_alur !== 'TERDAFTAR' && existing.status_alur !== 'PERLU_REVISI') {
              throw new AppError(
                409,
                'INVALID_STATUS_FOR_EDIT',
                `Nominasi berstatus ${existing.status_alur} tidak dapat disunting melalui formulir edit.`,
              );
            }

            if (payload.row_version !== Number(existing.row_version)) {
              throw new AppError(
                409,
                'VERSION_CONFLICT',
                'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum menyimpan.',
              );
            }

            const nextNomorSurat = payload.nomor_surat ?? existing.nomor_surat;
            const nextNomorSuratNorm = normalizeNomorSurat(nextNomorSurat);
            const nextTanggalSurat = payload.tanggal_surat ?? existing.tanggal_surat;
            const nextTahun = payload.tahun_anggaran ?? Number(existing.tahun_anggaran);
            const nextPerihal = payload.perihal ?? existing.perihal;
            const nextInstansi = payload.instansi_pengusul ?? existing.instansi_pengusul;
            const nextNamaPeserta = payload.nama_peserta ?? existing.nama_peserta;
            const nextNipPeserta = payload.nip_peserta ?? existing.nip_peserta;
            const nextJabatanPeserta = payload.jabatan_peserta ?? existing.jabatan_peserta;
            const nextKategoriId = payload.kategori_id ?? existing.kategori_id;
            const nextNegaraId = payload.negara_mitra_id ?? existing.negara_mitra_id;

            auditNip = nextNipPeserta;
            auditNomorNorm = nextNomorSuratNorm;
            auditKategoriId = nextKategoriId;
            auditTahun = nextTahun;

            await assertReferenceEntitiesActive(
              tx,
              nextKategoriId,
              nextNegaraId,
              nextKategoriId !== existing.kategori_id,
              nextNegaraId !== existing.negara_mitra_id,
            );

            const hardConflict = await detectHardConflict(tx, {
              nomorSuratNorm: nextNomorSuratNorm,
              nipPeserta: nextNipPeserta,
              kategoriId: nextKategoriId,
              tahunAnggaran: nextTahun,
              excludeId: existing.id,
            });
            if (hardConflict) {
              throw new Mov3DuplicateError(
                hardConflict.code,
                hardConflict.message,
                hardConflict.existing_id,
                hardConflict.nomor_surat,
              );
            }

            const identityChanged =
              nextNamaPeserta.trim().toLowerCase() !== existing.nama_peserta.trim().toLowerCase() ||
              nextInstansi.trim().toLowerCase() !== existing.instansi_pengusul.trim().toLowerCase() ||
              nextTahun !== Number(existing.tahun_anggaran) ||
              nextNipPeserta !== existing.nip_peserta;

            let softMatches: SoftDuplicateMatchDTO[] = [];
            if (identityChanged) {
              softMatches = await findSoftDuplicateMatches(tx, {
                namaPeserta: nextNamaPeserta,
                instansiPengusul: nextInstansi,
                tahunAnggaran: nextTahun,
                nipPeserta: nextNipPeserta,
                excludeId: existing.id,
              });
              if (softMatches.length > 0 && !payload.confirm_soft_duplicate) {
                throw new AppError(
                  409,
                  'SOFT_DUPLICATE_WARNING',
                  'Ditemukan nominasi aktif dengan nama peserta, instansi pengusul, dan tahun anggaran yang sama pada NIP berbeda. Konfirmasi untuk melanjutkan.',
                  { matches: softMatches },
                );
              }
            }

            const nextPdfOriginalName = storedPdf ? storedPdf.originalName : existing.pdf_original_name;
            const nextPdfStorageKey = storedPdf ? storedPdf.storageKey : existing.pdf_storage_key;
            const nextPdfSizeBytes = storedPdf ? storedPdf.sizeBytes : Number(existing.pdf_size_bytes);
            const nextPdfSha256 = storedPdf ? storedPdf.sha256 : existing.pdf_sha256;
            const nextPdfVersion = storedPdf
              ? Number(existing.pdf_version) + 1
              : Number(existing.pdf_version);

            if (storedPdf) {
              oldPdfKeyToDelete = existing.pdf_storage_key;
            }

            const coreIdentityChanged =
              nextNomorSuratNorm !== normalizeNomorSurat(existing.nomor_surat) ||
              nextNipPeserta !== existing.nip_peserta ||
              nextKategoriId !== existing.kategori_id ||
              nextNegaraId !== existing.negara_mitra_id ||
              nextTahun !== Number(existing.tahun_anggaran);

            const shouldResetChecklist =
              existing.status_alur === 'PERLU_REVISI' && (Boolean(storedPdf) || coreIdentityChanged);

            const nextChecklist = shouldResetChecklist
              ? ALL_FALSE_CHECKLIST
              : normalizeChecklist(existing.checklist_syarat);

            const nextDataTambahan =
              payload.data_tambahan_json !== undefined
                ? normalizeDataTambahan(payload.data_tambahan_json)
                : normalizeDataTambahan(existing.data_tambahan_json);

            await tx.query(
              `UPDATE nominasi
               SET
                 nomor_surat = $1,
                 nomor_surat_norm = $2,
                 tanggal_surat = $3::date,
                 tahun_anggaran = $4,
                 perihal = $5,
                 instansi_pengusul = $6,
                 nama_peserta = $7,
                 nip_peserta = $8,
                 jabatan_peserta = $9,
                 kategori_id = $10,
                 negara_mitra_id = $11,
                 pdf_original_name = $12,
                 pdf_storage_key = $13,
                 pdf_size_bytes = $14,
                 pdf_sha256 = $15,
                 pdf_version = $16,
                 checklist_syarat = $17::jsonb,
                 data_tambahan_json = $18::jsonb,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $19`,
              [
                nextNomorSurat,
                nextNomorSuratNorm,
                nextTanggalSurat,
                nextTahun,
                nextPerihal,
                nextInstansi,
                nextNamaPeserta,
                nextNipPeserta,
                nextJabatanPeserta,
                nextKategoriId,
                nextNegaraId,
                nextPdfOriginalName,
                nextPdfStorageKey,
                nextPdfSizeBytes,
                nextPdfSha256,
                nextPdfVersion,
                JSON.stringify(nextChecklist),
                JSON.stringify(nextDataTambahan),
                existing.id,
              ],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_UPDATED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Memperbarui berkas nominasi ${nextNomorSuratNorm} (${existing.status_alur})`,
              details: {
                nomor_surat_norm: nextNomorSuratNorm,
                nip_peserta_masked: maskNipOfficer(nextNipPeserta),
                pdf_replaced: Boolean(storedPdf),
                pdf_version: nextPdfVersion,
                checklist_reset: shouldResetChecklist,
              },
            });

            if (softMatches.length > 0 && payload.confirm_soft_duplicate) {
              await recordAuditLog(tx, {
                correlationId: req.correlationId,
                actorId: actor.id,
                actorRole: actor.role,
                action: 'SOFT_DUPLICATE_OVERRIDDEN',
                entityType: 'nominasi',
                entityId: existing.id,
                summary: `Konfirmasi lanjut peringatan lunak duplikat saat sunting ${nextNamaPeserta}`,
                details: {
                  matched_ids: softMatches.map((m) => m.id),
                  nip_peserta_masked: maskNipOfficer(nextNipPeserta),
                },
              });
            }

            const refreshedRow = await fetchNominasiRowById(tx, existing.id);
            if (!refreshedRow) {
              throw new Error('Failed to load updated nominasi row');
            }
            return mapNominasiRow(refreshedRow, true);
          });
        } catch (err) {
          const dupErr = err instanceof Mov3DuplicateError ? err : classifyPg23505(err);
          if (dupErr) {
            await recordDuplicateBlockedAudit(db, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              error: dupErr,
              nomorSuratNorm: auditNomorNorm,
              nipPeserta: auditNip,
              kategoriId: auditKategoriId,
              tahunAnggaran: auditTahun,
              targetId: id,
            });
            throw new AppError(409, dupErr.code, dupErr.message, {
              existing_id: dupErr.existingId,
            });
          }
          throw err;
        }

        // Only unlink the old PDF AFTER the DB transaction has committed
        if (oldPdfKeyToDelete) {
          await deletePdfByKeyQuietly(activeConfig.uploadDir, oldPdfKeyToDelete);
        }

        res.status(200).json(updatedDto);
      } catch (err) {
        await deletePdfFileQuietly(uploadedFile?.path);
        throw err;
      }
    }),
  );

  router.delete(
    '/:id',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const body = deleteNominasiSchema.parse(req.body ?? {});

      const deletedDto = await db.transaction(async (tx) => {
        const lockRes = await tx.query<{
          id: string;
          status_alur: StatusAlur;
          nomor_surat_norm: string;
          nip_peserta: string;
          nama_peserta: string;
        }>(
          `SELECT id, status_alur, nomor_surat_norm, nip_peserta, nama_peserta
           FROM nominasi
           WHERE id = $1 AND deleted_at IS NULL
           FOR UPDATE`,
          [id],
        );

        const existing = lockRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
        }

        if (existing.status_alur === 'DISAHKAN') {
          throw new AppError(
            409,
            'IMMUTABLE_RECORD',
            'Nominasi yang telah disahkan (DISAHKAN) bersifat imutabel dan tidak dapat dibatalkan.',
          );
        }

        const reason = body.alasan ?? 'Dibatalkan dan dihapus lunak oleh Administrator';
        await tx.query(
          `UPDATE nominasi
           SET
             status_alur = 'DIBATALKAN',
             deleted_at = NOW(),
             alasan_terminal = $1,
             terminal_from_status = $2,
             row_version = row_version + 1,
             updated_at = NOW()
           WHERE id = $3`,
          [reason, existing.status_alur, existing.id],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'NOMINASI_DELETED',
          entityType: 'nominasi',
          entityId: existing.id,
          summary: `Membatalkan dan menghapus lunak nominasi ${existing.nomor_surat_norm} (${existing.nama_peserta})`,
          details: {
            nomor_surat_norm: existing.nomor_surat_norm,
            nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
            terminal_from_status: existing.status_alur,
            alasan: reason,
          },
        });

        const updatedRow = await fetchNominasiRowById(tx, existing.id, true);
        if (!updatedRow) {
          throw new Error('Failed to load soft-deleted nominasi row');
        }
        return mapNominasiRow(updatedRow, false);
      });

      res.status(200).json(deletedDto);
    }),
  );

  router.get(
    '/:id/pdf',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res, next) => {
      const { id } = uuidParamSchema.parse(req.params);
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;

      const fileRes = await db.query<{
        pdf_storage_key: string;
        pdf_original_name: string;
      }>(
        `SELECT pdf_storage_key, pdf_original_name
         FROM nominasi
         WHERE id = $1 AND deleted_at IS NULL
         LIMIT 1`,
        [id],
      );

      const record = fileRes.rows[0];
      if (!record) {
        throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
      }

      const fullPath = resolveSafePdfPath(activeConfig.uploadDir, record.pdf_storage_key);
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(fullPath);
      } catch {
        throw new AppError(404, 'PDF_FILE_NOT_FOUND', 'Berkas PDF tidak ditemukan di penyimpanan.');
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader('inline', record.pdf_original_name, 'dokumen.pdf'),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(stat.size));

      const stream = fs.createReadStream(fullPath);
      stream.on('error', (err) => {
        if (!res.headersSent) {
          next(err);
        } else {
          res.destroy(err);
        }
      });
      stream.pipe(res);
    }),
  );

  router.patch(
    '/:id/verify',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = verifyNominasiSchema.parse(req.body ?? {});

      if (payload.target_status && payload.action && payload.target_status !== payload.action) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'target_status dan action tidak boleh berbeda.',
        );
      }
      const targetStatus = payload.target_status ?? payload.action;
      if (!targetStatus) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'target_status wajib diisi (PERLU_REVISI atau TERVERIFIKASI).',
        );
      }

      const updatedDto = await db.transaction(async (tx) => {
        const lockRes = await tx.query<{
          id: string;
          status_alur: StatusAlur;
          row_version: number;
          checklist_syarat: Partial<ChecklistSyarat> | null;
          catatan_verifikasi_internal: string | null;
          nomor_surat_norm: string;
          nip_peserta: string;
          peserta_user_id: string | null;
        }>(
          `SELECT
             id, status_alur, row_version, checklist_syarat,
             catatan_verifikasi_internal, nomor_surat_norm, nip_peserta,
             peserta_user_id
           FROM nominasi
           WHERE id = $1 AND deleted_at IS NULL
           FOR UPDATE`,
          [id],
        );

        const existing = lockRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
        }

        if (payload.row_version !== Number(existing.row_version)) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum menyimpan.',
          );
        }

        if (!canTransition(existing.status_alur, targetStatus, actor.role)) {
          throw new AppError(
            409,
            'INVALID_TRANSITION',
            `Transisi status verifikasi dari ${existing.status_alur} ke ${targetStatus} tidak diizinkan.`,
          );
        }

        const mergedChecklist = normalizeChecklist(existing.checklist_syarat);
        if (payload.checklist_syarat) {
          for (const key of CHECKLIST_KEYS) {
            if (payload.checklist_syarat[key] !== undefined) {
              mergedChecklist[key] = payload.checklist_syarat[key]!;
            }
          }
        }

        const nextInternalNote =
          payload.catatan_verifikasi_internal !== undefined
            ? payload.catatan_verifikasi_internal || null
            : existing.catatan_verifikasi_internal;

        if (targetStatus === 'PERLU_REVISI') {
          const revisionNote = (payload.catatan_revisi_publik ?? '').trim();
          if (!revisionNote) {
            throw new AppError(
              422,
              'REVISION_NOTE_REQUIRED',
              'Catatan revisi publik wajib diisi saat mengembalikan berkas untuk revisi.',
            );
          }

          await tx.query(
            `UPDATE nominasi
             SET
               status_alur = 'PERLU_REVISI',
               checklist_syarat = $1::jsonb,
               verifikator_id = $2,
               catatan_revisi_publik = $3,
               catatan_verifikasi_internal = $4,
               verified_at = NULL,
               row_version = row_version + 1,
               updated_at = NOW()
             WHERE id = $5`,
            [
              JSON.stringify(mergedChecklist),
              actor.id,
              revisionNote,
              nextInternalNote,
              existing.id,
            ],
          );

          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: actor.id,
            actorRole: actor.role,
            action: 'NOMINASI_REVISION_REQUESTED',
            entityType: 'nominasi',
            entityId: existing.id,
            summary: `Meminta revisi berkas nominasi ${existing.nomor_surat_norm}`,
            details: {
              from_status: existing.status_alur,
              to_status: 'PERLU_REVISI',
              checklist_syarat: mergedChecklist,
              catatan_revisi_publik: revisionNote,
              nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
            },
          });

          if (existing.peserta_user_id) {
            await createNotificationForUser(tx, existing.peserta_user_id, {
              title: 'Berkas Perlu Revisi',
              message: `Pengajuan ${existing.nomor_surat_norm} memerlukan revisi: ${revisionNote}`,
              category: 'REVISI',
              linkPath: '/peserta/tracking',
            });
          }
        } else {
          const missingKeys = CHECKLIST_KEYS.filter((k) => !mergedChecklist[k]);
          if (missingKeys.length > 0) {
            throw new AppError(
              422,
              'CHECKLIST_INCOMPLETE',
              'Seluruh 5 butir checklist syarat administrasi harus terpenuhi sebelum status TERVERIFIKASI.',
              { missing_keys: missingKeys },
            );
          }

          await tx.query(
            `UPDATE nominasi
             SET
               status_alur = 'TERVERIFIKASI',
               checklist_syarat = $1::jsonb,
               verifikator_id = $2,
               catatan_revisi_publik = NULL,
               catatan_verifikasi_internal = $3,
               verified_at = NOW(),
               row_version = row_version + 1,
               updated_at = NOW()
             WHERE id = $4`,
            [JSON.stringify(mergedChecklist), actor.id, nextInternalNote, existing.id],
          );

          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: actor.id,
            actorRole: actor.role,
            action: 'NOMINASI_VERIFIED',
            entityType: 'nominasi',
            entityId: existing.id,
            summary: `Memverifikasi lengkap 5 syarat nominasi ${existing.nomor_surat_norm}`,
            details: {
              from_status: existing.status_alur,
              to_status: 'TERVERIFIKASI',
              checklist_syarat: mergedChecklist,
              nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
            },
          });

          if (existing.peserta_user_id) {
            await createNotificationForUser(tx, existing.peserta_user_id, {
              title: 'Berkas Terverifikasi',
              message: `Pengajuan ${existing.nomor_surat_norm} telah lulus verifikasi 5 syarat administrasi dan menunggu disposisi Pimpinan.`,
              category: 'VERIFIKASI',
              linkPath: '/peserta/tracking',
            });
          }
          await createNotificationsForRoles(tx, ['PIMPINAN'], {
            title: 'Berkas Siap Disposisi',
            message: `Nominasi ${existing.nomor_surat_norm} telah terverifikasi lengkap dan siap didisposisikan.`,
            category: 'VERIFIKASI',
            linkPath: '/app/nominasi',
          });
        }

        const refreshed = await fetchNominasiRowById(tx, existing.id);
        if (!refreshed) {
          throw new Error('Failed to load verified nominasi row');
        }
        return mapNominasiRow(refreshed, true);
      });

      res.status(200).json(updatedDto);
    }),
  );

  router.patch(
    '/:id/dispose',
    requireAuth,
    requireRole(['PIMPINAN', 'VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = disposeNominasiSchema.parse(req.body ?? {});
      const operation = resolveDisposeOperation(payload);

      if (actor.role === 'VERIFIKATOR') {
        if (
          (operation !== 'DIPROSES' && operation !== 'SELESAI') ||
          payload.pic_user_id !== undefined ||
          payload.instruksi_disposisi !== undefined
        ) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'Verifikator PIC hanya dapat memperbarui progres disposisi (DIPROSES/SELESAI).',
          );
        }
      }

      const updatedDto = await db.transaction(async (tx) => {
        const lockRes = await tx.query<{
          id: string;
          status_alur: StatusAlur;
          disposisi_status: DisposisiStatus;
          pic_user_id: string | null;
          row_version: number;
          nomor_surat_norm: string;
          nip_peserta: string;
          peserta_user_id: string | null;
        }>(
          `SELECT
             id, status_alur, disposisi_status, pic_user_id,
             row_version, nomor_surat_norm, nip_peserta, peserta_user_id
           FROM nominasi
           WHERE id = $1 AND deleted_at IS NULL
           FOR UPDATE`,
          [id],
        );

        const existing = lockRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
        }

        if (actor.role === 'VERIFIKATOR' && actor.id !== existing.pic_user_id) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'Hanya PIC Verifikator yang ditunjuk yang dapat memperbarui progres disposisi ini.',
          );
        }

        if (payload.row_version !== Number(existing.row_version)) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum menyimpan.',
          );
        }

        switch (operation) {
          case 'ASSIGN_PIC': {
            if (!canTransition(existing.status_alur, 'DISPOSISI_BARU', actor.role)) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Penunjukan PIC hanya dapat dilakukan dari status TERVERIFIKASI (status saat ini: ${existing.status_alur}).`,
              );
            }

            const picUserId = payload.pic_user_id;
            const instruksi = (payload.instruksi_disposisi ?? '').trim();
            if (!picUserId) {
              throw new AppError(422, 'PIC_REQUIRED', 'PIC Verifikator wajib dipilih.');
            }
            if (!instruksi) {
              throw new AppError(
                422,
                'DISPOSITION_INSTRUCTION_REQUIRED',
                'Instruksi disposisi wajib diisi.',
              );
            }

            const picRes = await tx.query<{ id: string; full_name: string }>(
              `SELECT u.id, u.full_name
               FROM users u
               INNER JOIN roles r ON r.id = u.role_id
               WHERE u.id = $1 AND r.code = 'VERIFIKATOR' AND u.is_active = TRUE
               LIMIT 1`,
              [picUserId],
            );
            const picUser = picRes.rows[0];
            if (!picUser) {
              throw new AppError(
                422,
                'INVALID_PIC',
                'PIC harus merupakan akun VERIFIKATOR yang aktif.',
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DISPOSISI_BARU',
                 disposisi_status = 'BARU',
                 pic_user_id = $1,
                 instruksi_disposisi = $2,
                 pimpinan_id = $3,
                 disposed_at = NOW(),
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $4`,
              [picUser.id, instruksi, actor.id, existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_DISPOSED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Menerbitkan disposisi nominasi ${existing.nomor_surat_norm} kepada PIC ${picUser.full_name}`,
              details: {
                from_status: existing.status_alur,
                to_status: 'DISPOSISI_BARU',
                disposisi_status: 'BARU',
                pic_user_id: picUser.id,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });

            await createNotificationForUser(tx, picUser.id, {
              title: 'Disposisi Baru Diterima',
              message: `Anda ditugaskan sebagai PIC untuk nominasi ${existing.nomor_surat_norm}: ${instruksi}`,
              category: 'DISPOSISI',
              linkPath: '/app/nominasi',
            });
            if (existing.peserta_user_id) {
              await createNotificationForUser(tx, existing.peserta_user_id, {
                title: 'Pengajuan Didisposisikan',
                message: `Berkas ${existing.nomor_surat_norm} telah didisposisikan oleh Pimpinan ke PIC Verifikator.`,
                category: 'DISPOSISI',
                linkPath: '/peserta/tracking',
              });
            }
            break;
          }

          case 'DIPROSES': {
            if (
              existing.status_alur !== 'DISPOSISI_BARU' ||
              existing.disposisi_status !== 'BARU' ||
              !canTransition(existing.status_alur, 'DISPOSISI_DIPROSES', actor.role)
            ) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Status disposisi hanya dapat digerakkan ke DIPROSES dari DISPOSISI_BARU (saat ini: ${existing.status_alur}/${existing.disposisi_status}).`,
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DISPOSISI_DIPROSES',
                 disposisi_status = 'DIPROSES',
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $1`,
              [existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_DISPOSITION_UPDATED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Memproses disposisi nominasi ${existing.nomor_surat_norm} (DIPROSES)`,
              details: {
                from_status: existing.status_alur,
                to_status: 'DISPOSISI_DIPROSES',
                from_disposisi: existing.disposisi_status,
                to_disposisi: 'DIPROSES',
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }

          case 'SELESAI': {
            // Same-state status_alur update (DISPOSISI_DIPROSES -> DISPOSISI_DIPROSES); do NOT call canTransition.
            if (
              existing.status_alur !== 'DISPOSISI_DIPROSES' ||
              existing.disposisi_status !== 'DIPROSES'
            ) {
              throw new AppError(
                409,
                'INVALID_DISPOSITION_STATE',
                `Disposisi hanya dapat ditandai SELESAI saat berstatus DISPOSISI_DIPROSES/DIPROSES (saat ini: ${existing.status_alur}/${existing.disposisi_status}).`,
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 disposisi_status = 'SELESAI',
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $1`,
              [existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_DISPOSITION_UPDATED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Menyelesaikan tindak lanjut disposisi nominasi ${existing.nomor_surat_norm} (SELESAI)`,
              details: {
                status_alur: existing.status_alur,
                from_disposisi: existing.disposisi_status,
                to_disposisi: 'SELESAI',
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }

          case 'RETURN_TO_REVISION': {
            if (!canTransition(existing.status_alur, 'PERLU_REVISI', actor.role)) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Pengembalian ke revisi oleh Pimpinan hanya diizinkan dari status DISPOSISI_DIPROSES (saat ini: ${existing.status_alur}).`,
              );
            }

            const revisionNote = (payload.catatan_revisi_publik ?? '').trim();
            if (!revisionNote) {
              throw new AppError(
                422,
                'REVISION_NOTE_REQUIRED',
                'Catatan revisi publik wajib diisi saat mengembalikan berkas ke tahap revisi.',
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'PERLU_REVISI',
                 disposisi_status = 'BELUM',
                 pic_user_id = NULL,
                 instruksi_disposisi = NULL,
                 disposed_at = NULL,
                 catatan_revisi_publik = $1,
                 verified_at = NULL,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $2`,
              [revisionNote, existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_RETURNED_TO_REVISION',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Mengembalikan nominasi ${existing.nomor_surat_norm} ke status PERLU_REVISI`,
              details: {
                from_status: existing.status_alur,
                to_status: 'PERLU_REVISI',
                catatan_revisi_publik: revisionNote,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });

            if (existing.peserta_user_id) {
              await createNotificationForUser(tx, existing.peserta_user_id, {
                title: 'Pengajuan Dikembalikan untuk Revisi',
                message: `Pimpinan mengembalikan berkas ${existing.nomor_surat_norm} untuk revisi: ${revisionNote}`,
                category: 'REVISI',
                linkPath: '/peserta/tracking',
              });
            }
            await createNotificationsForRoles(tx, ['VERIFIKATOR'], {
              title: 'Disposisi Dikembalikan ke Revisi',
              message: `Nominasi ${existing.nomor_surat_norm} dikembalikan oleh Pimpinan untuk revisi.`,
              category: 'REVISI',
              linkPath: '/app/nominasi',
            });
            break;
          }

          case 'DITOLAK': {
            if (!canTransition(existing.status_alur, 'DITOLAK', actor.role)) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Penolakan nominasi tidak diizinkan dari status ${existing.status_alur}.`,
              );
            }

            const reason = (payload.alasan_terminal ?? '').trim();
            if (!reason) {
              throw new AppError(
                422,
                'TERMINAL_REASON_REQUIRED',
                'Alasan penolakan wajib diisi.',
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DITOLAK',
                 alasan_terminal = $1,
                 terminal_from_status = $2,
                 pimpinan_id = $3,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $4`,
              [reason, existing.status_alur, actor.id, existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_REJECTED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Menolak nominasi ${existing.nomor_surat_norm} dari tahap ${existing.status_alur}`,
              details: {
                from_status: existing.status_alur,
                to_status: 'DITOLAK',
                terminal_from_status: existing.status_alur,
                alasan_terminal: reason,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });

            if (existing.peserta_user_id) {
              await createNotificationForUser(tx, existing.peserta_user_id, {
                title: 'Pengajuan Ditolak',
                message: `Pengajuan ${existing.nomor_surat_norm} ditolak oleh Pimpinan. Alasan: ${reason}`,
                category: 'PENOLAKAN',
                linkPath: '/peserta/tracking',
              });
            }
            await createNotificationsForRoles(tx, ['VERIFIKATOR', 'ADMIN'], {
              title: 'Nominasi Ditolak Pimpinan',
              message: `Nominasi ${existing.nomor_surat_norm} telah ditolak. Alasan: ${reason}`,
              category: 'PENOLAKAN',
              linkPath: '/app/nominasi',
            });
            break;
          }
        }

        const refreshed = await fetchNominasiRowById(tx, existing.id);
        if (!refreshed) {
          throw new Error('Failed to load disposed nominasi row');
        }
        return mapNominasiRow(refreshed, actor.role === 'VERIFIKATOR');
      });

      res.status(200).json(updatedDto);
    }),
  );

  router.post(
    '/:id/endorse',
    requireAuth,
    requireRole(['PIMPINAN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = endorseNominasiSchema.parse(req.body ?? {});

      const MAX_ENDORSE_ATTEMPTS = 5;
      let endorsedDto: NominasiDTO | null = null;

      for (let attempt = 1; attempt <= MAX_ENDORSE_ATTEMPTS; attempt += 1) {
        try {
          endorsedDto = await db.transaction(async (tx) => {
            const lockRes = await tx.query<{
              id: string;
              nomor_surat: string;
              nomor_surat_norm: string;
              tahun_anggaran: number;
              instansi_pengusul: string;
              nama_peserta: string;
              nip_peserta: string;
              pdf_sha256: string;
              status_alur: StatusAlur;
              disposisi_status: DisposisiStatus;
              row_version: number;
              peserta_user_id: string | null;
            }>(
              `SELECT
                 id, nomor_surat, nomor_surat_norm, tahun_anggaran,
                 instansi_pengusul, nama_peserta, nip_peserta, pdf_sha256,
                 status_alur, disposisi_status, row_version, peserta_user_id
               FROM nominasi
               WHERE id = $1 AND deleted_at IS NULL
               FOR UPDATE`,
              [id],
            );

            const existing = lockRes.rows[0];
            if (!existing) {
              throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
            }

            if (payload.row_version !== Number(existing.row_version)) {
              throw new AppError(
                409,
                'VERSION_CONFLICT',
                'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum mengesahkan.',
              );
            }

            if (
              !canTransition(existing.status_alur, 'DISAHKAN', actor.role) ||
              existing.disposisi_status !== 'SELESAI'
            ) {
              throw new AppError(
                409,
                'ENDORSEMENT_NOT_READY',
                `Pengesahan Tahap 04 hanya dapat dijalankan pada status DISPOSISI_DIPROSES dengan disposisi SELESAI (saat ini: ${existing.status_alur}/${existing.disposisi_status}).`,
              );
            }

            const userRes = await tx.query<{ password_hash: string; is_active: boolean }>(
              'SELECT password_hash, is_active FROM users WHERE id = $1 LIMIT 1',
              [actor.id],
            );
            const pimpinanUser = userRes.rows[0];
            if (
              !pimpinanUser ||
              !pimpinanUser.is_active ||
              !verifyPassword(payload.password, pimpinanUser.password_hash)
            ) {
              throw new AppError(
                401,
                'INVALID_PASSWORD',
                'Kata sandi konfirmasi Pimpinan tidak sesuai.',
              );
            }

            const issuedAt = new Date();
            const currentYear = issuedAt.getUTCFullYear();
            const yearPrefix = `BSRE-SIM-${currentYear}-`;
            const seqRes = await tx.query<{ pengesahan_nomor: string }>(
              `SELECT pengesahan_nomor
               FROM nominasi
               WHERE pengesahan_nomor LIKE $1
               ORDER BY LENGTH(pengesahan_nomor) DESC, pengesahan_nomor DESC
               LIMIT 1`,
              [`${yearPrefix}%`],
            );
            const latestNomor = seqRes.rows[0]?.pengesahan_nomor;
            const tailStr =
              latestNomor && latestNomor.startsWith(yearPrefix)
                ? latestNomor.slice(yearPrefix.length)
                : '';
            const parsedTail = tailStr ? Number.parseInt(tailStr, 10) : 0;
            const nextSequence =
              Number.isFinite(parsedTail) && parsedTail >= 0 ? parsedTail + 1 : 1;

            const endorsement = endorsementService.issueEndorsement(
              {
                id: existing.id,
                nomor_surat: existing.nomor_surat,
                nomor_surat_norm: existing.nomor_surat_norm,
                tahun_anggaran: Number(existing.tahun_anggaran),
                instansi_pengusul: existing.instansi_pengusul,
                nama_peserta: existing.nama_peserta,
                pdf_sha256: existing.pdf_sha256,
              },
              {
                id: actor.id,
                username: actor.username,
                full_name: actor.full_name,
              },
              { sequenceNumber: nextSequence, issuedAt },
            );

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DISAHKAN',
                 pimpinan_id = $1,
                 pengesahan_nomor = $2,
                 pengesahan_digest_sha256 = $3,
                 pengesahan_mode = $4,
                 endorsed_at = $5::timestamptz,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $6`,
              [
                actor.id,
                endorsement.pengesahan_nomor,
                endorsement.pengesahan_digest_sha256,
                endorsement.pengesahan_mode,
                endorsement.endorsed_at,
                existing.id,
              ],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_ENDORSED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Mengesahkan Tahap 04 nominasi ${existing.nomor_surat_norm} (${endorsement.pengesahan_nomor})`,
              details: {
                pengesahan_nomor: endorsement.pengesahan_nomor,
                pengesahan_digest_sha256: endorsement.pengesahan_digest_sha256,
                pengesahan_mode: endorsement.pengesahan_mode,
                endorsed_at: endorsement.endorsed_at,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });

            if (existing.peserta_user_id) {
              await createNotificationForUser(tx, existing.peserta_user_id, {
                title: 'Pengajuan Disahkan',
                message: `Selamat, pengajuan ${existing.nomor_surat_norm} telah disahkan pada Tahap 04 dengan nomor ${endorsement.pengesahan_nomor}.`,
                category: 'PENGESAHAN',
                linkPath: '/peserta/tracking',
              });
            }
            await createNotificationsForRoles(tx, ['VERIFIKATOR', 'ADMIN'], {
              title: 'Nominasi Resmi Disahkan',
              message: `Nominasi ${existing.nomor_surat_norm} telah disahkan (${endorsement.pengesahan_nomor}).`,
              category: 'PENGESAHAN',
              linkPath: '/app/nominasi',
            });

            const refreshed = await fetchNominasiRowById(tx, existing.id);
            if (!refreshed) {
              throw new Error('Failed to load endorsed nominasi row');
            }
            return mapNominasiRow(refreshed, false);
          });
          break;
        } catch (err) {
          if (isPengesahanUniqueCollision(err) && attempt < MAX_ENDORSE_ATTEMPTS) {
            continue;
          }
          throw err;
        }
      }

      if (!endorsedDto) {
        throw new Error('Failed to issue endorsement after retries');
      }

      res.status(200).json(endorsedDto);
    }),
  );

  return router;
}
