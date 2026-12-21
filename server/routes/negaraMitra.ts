import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { INTERNAL_ROLE_CODES, SKEMA_KEMITRAAN } from '../../shared/constants';
import type { NegaraMitraDTO, SkemaKemitraan } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';
import { recordAuditLog } from '../services/audit';

const listQuerySchema = z.object({
  skema: z.enum(SKEMA_KEMITRAAN).optional(),
  activeOnly: z.enum(['true', 'false']).optional(),
});

const uuidParamSchema = z.object({
  id: z.string().uuid('ID negara mitra tidak valid.'),
});

const createNegaraMitraSchema = z.object({
  kode_negara: z
    .string()
    .trim()
    .min(2, 'Kode negara minimal 2 karakter.')
    .max(10, 'Kode negara maksimal 10 karakter.')
    .transform((v) => v.toUpperCase()),
  nama_negara: z.string().trim().min(1, 'Nama negara mitra wajib diisi.').max(100),
  lembaga_donor: z.string().trim().min(1, 'Lembaga donor wajib diisi.').max(150),
  skema_kemitraan: z.enum(SKEMA_KEMITRAAN, {
    errorMap: () => ({ message: 'Skema kemitraan harus BILATERAL atau MULTILATERAL.' }),
  }),
  kawasan_geografis: z.string().trim().min(1, 'Kawasan geografis wajib diisi.').max(80),
  fokus_sektor: z.string().trim().min(1, 'Fokus sektor wajib diisi.').max(150),
  is_active: z.boolean().optional().default(true),
});

const updateNegaraMitraSchema = z
  .object({
    kode_negara: z
      .string()
      .trim()
      .min(2, 'Kode negara minimal 2 karakter.')
      .max(10, 'Kode negara maksimal 10 karakter.')
      .transform((v) => v.toUpperCase())
      .optional(),
    nama_negara: z.string().trim().min(1, 'Nama negara mitra tidak boleh kosong.').max(100).optional(),
    lembaga_donor: z.string().trim().min(1, 'Lembaga donor tidak boleh kosong.').max(150).optional(),
    skema_kemitraan: z
      .enum(SKEMA_KEMITRAAN, {
        errorMap: () => ({ message: 'Skema kemitraan harus BILATERAL atau MULTILATERAL.' }),
      })
      .optional(),
    kawasan_geografis: z
      .string()
      .trim()
      .min(1, 'Kawasan geografis tidak boleh kosong.')
      .max(80)
      .optional(),
    fokus_sektor: z.string().trim().min(1, 'Fokus sektor tidak boleh kosong.').max(150).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Minimal satu field negara mitra harus diperbarui.',
  });

interface NegaraMitraRow {
  id: string;
  kode_negara: string;
  nama_negara: string;
  lembaga_donor: string;
  skema_kemitraan: SkemaKemitraan;
  kawasan_geografis: string;
  fokus_sektor: string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  jumlah_arsip?: number;
}

export interface NegaraMitraWithCountDTO extends NegaraMitraDTO {
  jumlah_arsip: number;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapNegaraMitraRow(row: NegaraMitraRow): NegaraMitraWithCountDTO {
  return {
    id: row.id,
    kode_negara: row.kode_negara,
    nama_negara: row.nama_negara,
    lembaga_donor: row.lembaga_donor,
    skema_kemitraan: row.skema_kemitraan,
    kawasan_geografis: row.kawasan_geografis,
    fokus_sektor: row.fokus_sektor,
    is_active: Boolean(row.is_active),
    jumlah_arsip: Number(row.jumlah_arsip ?? 0),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

export function createNegaraMitraRouter(db: DbAdapter): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const { skema, activeOnly } = listQuerySchema.parse(req.query);
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (skema) {
        params.push(skema);
        conditions.push(`nm.skema_kemitraan = $${params.length}`);
      }
      if (activeOnly === 'true') {
        conditions.push('nm.is_active = TRUE');
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const result = await db.query<NegaraMitraRow>(
        `SELECT
           nm.id,
           nm.kode_negara,
           nm.nama_negara,
           nm.lembaga_donor,
           nm.skema_kemitraan,
           nm.kawasan_geografis,
           nm.fokus_sektor,
           nm.is_active,
           nm.created_at,
           nm.updated_at,
           COUNT(n.id)::int AS jumlah_arsip
         FROM negara_mitra nm
         LEFT JOIN nominasi n ON n.negara_mitra_id = nm.id AND n.deleted_at IS NULL
         ${whereClause}
         GROUP BY nm.id
         ORDER BY nm.nama_negara ASC`,
        params,
      );

      res.status(200).json({ items: result.rows.map(mapNegaraMitraRow) });
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const payload = createNegaraMitraSchema.parse(req.body);
      const id = randomUUID();

      const created = await db.transaction(async (tx) => {
        const insertRes = await tx.query<NegaraMitraRow>(
          `INSERT INTO negara_mitra (
             id, kode_negara, nama_negara, lembaga_donor, skema_kemitraan,
             kawasan_geografis, fokus_sektor, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING
             id, kode_negara, nama_negara, lembaga_donor, skema_kemitraan,
             kawasan_geografis, fokus_sektor, is_active, created_at, updated_at`,
          [
            id,
            payload.kode_negara,
            payload.nama_negara,
            payload.lembaga_donor,
            payload.skema_kemitraan,
            payload.kawasan_geografis,
            payload.fokus_sektor,
            payload.is_active,
          ],
        );

        const row = insertRes.rows[0];
        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'NEGARA_MITRA_CREATED',
          entityType: 'negara_mitra',
          entityId: row.id,
          summary: `Menambahkan negara mitra ${row.kode_negara} (${row.nama_negara})`,
          details: {
            kode_negara: row.kode_negara,
            nama_negara: row.nama_negara,
            skema_kemitraan: row.skema_kemitraan,
            is_active: row.is_active,
          },
        });

        return mapNegaraMitraRow({ ...row, jumlah_arsip: 0 });
      });

      res.status(201).json(created);
    }),
  );

  router.put(
    '/:id',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = updateNegaraMitraSchema.parse(req.body);

      const updated = await db.transaction(async (tx) => {
        const existingRes = await tx.query<NegaraMitraRow>(
          `SELECT
             id, kode_negara, nama_negara, lembaga_donor, skema_kemitraan,
             kawasan_geografis, fokus_sektor, is_active, created_at, updated_at
           FROM negara_mitra
           WHERE id = $1
           FOR UPDATE`,
          [id],
        );

        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Negara mitra tidak ditemukan.');
        }

        const nextKode = payload.kode_negara ?? existing.kode_negara;
        const nextNama = payload.nama_negara ?? existing.nama_negara;
        const nextDonor = payload.lembaga_donor ?? existing.lembaga_donor;
        const nextSkema = payload.skema_kemitraan ?? existing.skema_kemitraan;
        const nextKawasan = payload.kawasan_geografis ?? existing.kawasan_geografis;
        const nextSektor = payload.fokus_sektor ?? existing.fokus_sektor;
        const nextActive = payload.is_active ?? Boolean(existing.is_active);

        const updateRes = await tx.query<NegaraMitraRow>(
          `UPDATE negara_mitra
           SET
             kode_negara = $1,
             nama_negara = $2,
             lembaga_donor = $3,
             skema_kemitraan = $4,
             kawasan_geografis = $5,
             fokus_sektor = $6,
             is_active = $7,
             updated_at = NOW()
           WHERE id = $8
           RETURNING
             id, kode_negara, nama_negara, lembaga_donor, skema_kemitraan,
             kawasan_geografis, fokus_sektor, is_active, created_at, updated_at`,
          [nextKode, nextNama, nextDonor, nextSkema, nextKawasan, nextSektor, nextActive, id],
        );

        const countRes = await tx.query<{ jumlah_arsip: number }>(
          `SELECT COUNT(*)::int AS jumlah_arsip
           FROM nominasi
           WHERE negara_mitra_id = $1 AND deleted_at IS NULL`,
          [id],
        );

        const row = updateRes.rows[0];
        const jumlahArsip = Number(countRes.rows[0]?.jumlah_arsip ?? 0);

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'NEGARA_MITRA_UPDATED',
          entityType: 'negara_mitra',
          entityId: row.id,
          summary: `Memperbarui negara mitra ${row.kode_negara} (${row.nama_negara})`,
          details: {
            kode_negara: row.kode_negara,
            nama_negara: row.nama_negara,
            skema_kemitraan: row.skema_kemitraan,
            is_active: row.is_active,
          },
        });

        return mapNegaraMitraRow({ ...row, jumlah_arsip: jumlahArsip });
      });

      res.status(200).json(updated);
    }),
  );

  return router;
}
