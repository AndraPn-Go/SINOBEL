import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { INTERNAL_ROLE_CODES, SCHOLARSHIP_CATEGORIES } from '../../shared/constants';
import type { KategoriDTO, ScholarshipCategoryType } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';
import { recordAuditLog } from '../services/audit';

const listQuerySchema = z.object({
  activeOnly: z.enum(['true', 'false']).optional(),
});

const uuidParamSchema = z.object({
  id: z.string().uuid('ID kategori tidak valid.'),
});

const createKategoriSchema = z.object({
  kode_kategori: z.string().trim().min(1, 'Kode kategori wajib diisi.').max(30),
  nama_program: z.string().trim().min(1, 'Nama program wajib diisi.').max(150),
  jenis_dokumen: z.enum(SCHOLARSHIP_CATEGORIES, {
    errorMap: () => ({
      message: 'Jenis dokumen harus salah satu dari 6 skema beasiswa & pelatihan luar negeri ASN.',
    }),
  }),
  kuota_tahunan: z
    .number({ invalid_type_error: 'Kuota tahunan harus berupa angka.' })
    .int('Kuota tahunan harus berupa bilangan bulat.')
    .min(0, 'Kuota tahunan minimal 0.'),
  deskripsi: z.string().trim().min(1, 'Deskripsi program wajib diisi.').max(1000),
  is_active: z.boolean().optional().default(true),
});

const updateKategoriSchema = z
  .object({
    kode_kategori: z.string().trim().min(1, 'Kode kategori tidak boleh kosong.').max(30).optional(),
    nama_program: z.string().trim().min(1, 'Nama program tidak boleh kosong.').max(150).optional(),
    jenis_dokumen: z
      .enum(SCHOLARSHIP_CATEGORIES, {
        errorMap: () => ({
          message: 'Jenis dokumen harus salah satu dari 6 skema beasiswa & pelatihan luar negeri ASN.',
        }),
      })
      .optional(),
    kuota_tahunan: z
      .number({ invalid_type_error: 'Kuota tahunan harus berupa angka.' })
      .int('Kuota tahunan harus berupa bilangan bulat.')
      .min(0, 'Kuota tahunan minimal 0.')
      .optional(),
    deskripsi: z.string().trim().min(1, 'Deskripsi program tidak boleh kosong.').max(1000).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Minimal satu field kategori harus diperbarui.',
  });

interface KategoriRow {
  id: string;
  kode_kategori: string;
  nama_program: string;
  jenis_dokumen: ScholarshipCategoryType;
  kuota_tahunan: number;
  deskripsi: string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
  jumlah_arsip?: number;
}

export interface KategoriWithCountDTO extends KategoriDTO {
  jumlah_arsip: number;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapKategoriRow(row: KategoriRow): KategoriWithCountDTO {
  return {
    id: row.id,
    kode_kategori: row.kode_kategori,
    nama_program: row.nama_program,
    jenis_dokumen: row.jenis_dokumen,
    kuota_tahunan: Number(row.kuota_tahunan),
    deskripsi: row.deskripsi,
    is_active: Boolean(row.is_active),
    jumlah_arsip: Number(row.jumlah_arsip ?? 0),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

export function createKategoriRouter(db: DbAdapter): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (req, res) => {
      const { activeOnly } = listQuerySchema.parse(req.query);
      const whereClause = activeOnly === 'true' ? 'WHERE k.is_active = TRUE' : '';

      const result = await db.query<KategoriRow>(
        `SELECT
           k.id,
           k.kode_kategori,
           k.nama_program,
           k.jenis_dokumen,
           k.kuota_tahunan,
           k.deskripsi,
           k.is_active,
           k.created_at,
           k.updated_at,
           COUNT(n.id)::int AS jumlah_arsip
         FROM kategori k
         LEFT JOIN nominasi n ON n.kategori_id = k.id AND n.deleted_at IS NULL
         ${whereClause}
         GROUP BY k.id
         ORDER BY k.kode_kategori ASC`,
      );

      res.status(200).json({ items: result.rows.map(mapKategoriRow) });
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const payload = createKategoriSchema.parse(req.body);
      const id = randomUUID();

      const created = await db.transaction(async (tx) => {
        const insertRes = await tx.query<KategoriRow>(
          `INSERT INTO kategori (
             id, kode_kategori, nama_program, jenis_dokumen, kuota_tahunan, deskripsi, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING
             id, kode_kategori, nama_program, jenis_dokumen, kuota_tahunan,
             deskripsi, is_active, created_at, updated_at`,
          [
            id,
            payload.kode_kategori,
            payload.nama_program,
            payload.jenis_dokumen,
            payload.kuota_tahunan,
            payload.deskripsi,
            payload.is_active,
          ],
        );

        const row = insertRes.rows[0];
        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'KATEGORI_CREATED',
          entityType: 'kategori',
          entityId: row.id,
          summary: `Menambahkan kategori beasiswa ${row.kode_kategori} (${row.nama_program})`,
          details: {
            kode_kategori: row.kode_kategori,
            nama_program: row.nama_program,
            jenis_dokumen: row.jenis_dokumen,
            kuota_tahunan: row.kuota_tahunan,
            is_active: row.is_active,
          },
        });

        return mapKategoriRow({ ...row, jumlah_arsip: 0 });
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
      const payload = updateKategoriSchema.parse(req.body);

      const updated = await db.transaction(async (tx) => {
        const existingRes = await tx.query<KategoriRow>(
          `SELECT
             id, kode_kategori, nama_program, jenis_dokumen, kuota_tahunan,
             deskripsi, is_active, created_at, updated_at
           FROM kategori
           WHERE id = $1
           FOR UPDATE`,
          [id],
        );

        const existing = existingRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Kategori beasiswa tidak ditemukan.');
        }

        const nextKode = payload.kode_kategori ?? existing.kode_kategori;
        const nextNama = payload.nama_program ?? existing.nama_program;
        const nextJenis = payload.jenis_dokumen ?? existing.jenis_dokumen;
        const nextKuota = payload.kuota_tahunan ?? Number(existing.kuota_tahunan);
        const nextDeskripsi = payload.deskripsi ?? existing.deskripsi;
        const nextActive = payload.is_active ?? Boolean(existing.is_active);

        const updateRes = await tx.query<KategoriRow>(
          `UPDATE kategori
           SET
             kode_kategori = $1,
             nama_program = $2,
             jenis_dokumen = $3,
             kuota_tahunan = $4,
             deskripsi = $5,
             is_active = $6,
             updated_at = NOW()
           WHERE id = $7
           RETURNING
             id, kode_kategori, nama_program, jenis_dokumen, kuota_tahunan,
             deskripsi, is_active, created_at, updated_at`,
          [nextKode, nextNama, nextJenis, nextKuota, nextDeskripsi, nextActive, id],
        );

        const countRes = await tx.query<{ jumlah_arsip: number }>(
          `SELECT COUNT(*)::int AS jumlah_arsip
           FROM nominasi
           WHERE kategori_id = $1 AND deleted_at IS NULL`,
          [id],
        );

        const row = updateRes.rows[0];
        const jumlahArsip = Number(countRes.rows[0]?.jumlah_arsip ?? 0);

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'KATEGORI_UPDATED',
          entityType: 'kategori',
          entityId: row.id,
          summary: `Memperbarui kategori beasiswa ${row.kode_kategori} (${row.nama_program})`,
          details: {
            kode_kategori: row.kode_kategori,
            jenis_dokumen: row.jenis_dokumen,
            kuota_tahunan: row.kuota_tahunan,
            is_active: row.is_active,
          },
        });

        return mapKategoriRow({ ...row, jumlah_arsip: jumlahArsip });
      });

      res.status(200).json(updated);
    }),
  );

  return router;
}
