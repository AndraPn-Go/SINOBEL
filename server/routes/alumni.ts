import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { AlumniDTO, ScholarshipCategoryType } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';
import { recordAuditLog } from '../services/audit';

interface AlumniRow {
  id: string;
  nama_lengkap: string;
  instansi: string;
  kategori_id: string | null;
  kategori_nama: string | null;
  kategori_jenis: ScholarshipCategoryType | null;
  negara_mitra_id: string | null;
  negara_nama: string | null;
  kampus_lembaga: string;
  tahun_lulus: number;
  ringkasan_capaian: string;
  tampil_publik: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

const uuidParamSchema = z.object({
  id: z.string().uuid('ID alumni tidak valid.'),
});

const alumniBodySchema = z.object({
  nama_lengkap: z.string().trim().min(1, 'Nama lengkap alumni wajib diisi.').max(150),
  instansi: z.string().trim().min(1, 'Asal instansi wajib diisi.').max(180),
  kategori_id: z.string().uuid('Kategori beasiswa tidak valid.').nullable().optional(),
  negara_mitra_id: z.string().uuid('Negara mitra tidak valid.').nullable().optional(),
  kampus_lembaga: z.string().trim().min(1, 'Kampus atau lembaga tujuan wajib diisi.').max(180),
  tahun_lulus: z.coerce
    .number()
    .int('Tahun lulus harus bilangan bulat.')
    .min(1990, 'Tahun lulus minimal 1990.')
    .max(2100, 'Tahun lulus maksimal 2100.'),
  ringkasan_capaian: z.string().trim().min(1, 'Ringkasan capaian wajib diisi.').max(1000),
  tampil_publik: z.boolean().optional().default(true),
});

const alumniFilterSchema = z.object({
  q: z.string().trim().optional(),
  tahun_lulus: z.string().trim().optional(),
  kategori_id: z.string().trim().optional(),
  negara_mitra_id: z.string().trim().optional(),
  instansi: z.string().trim().optional(),
});

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapAlumniRow(row: AlumniRow): AlumniDTO {
  return {
    id: row.id,
    nama_lengkap: row.nama_lengkap,
    instansi: row.instansi,
    kategori_id: row.kategori_id,
    kategori_nama: row.kategori_nama,
    kategori_jenis: row.kategori_jenis,
    negara_mitra_id: row.negara_mitra_id,
    negara_nama: row.negara_nama,
    kampus_lembaga: row.kampus_lembaga,
    tahun_lulus: Number(row.tahun_lulus),
    ringkasan_capaian: row.ringkasan_capaian,
    tampil_publik: Boolean(row.tampil_publik),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

const ALUMNI_SELECT_SQL = `
  SELECT
    a.id,
    a.nama_lengkap,
    a.instansi,
    a.kategori_id,
    k.nama_program AS kategori_nama,
    k.jenis_dokumen AS kategori_jenis,
    a.negara_mitra_id,
    nm.nama_negara AS negara_nama,
    a.kampus_lembaga,
    a.tahun_lulus,
    a.ringkasan_capaian,
    a.tampil_publik,
    a.created_at,
    a.updated_at
  FROM alumni a
  LEFT JOIN kategori k ON k.id = a.kategori_id
  LEFT JOIN negara_mitra nm ON nm.id = a.negara_mitra_id
`;

export function createAlumniRouter(db: DbAdapter): Router {
  const router = Router();

  // View & filter allowed for ADMIN and VERIFIKATOR only
  router.get(
    '/',
    requireAuth,
    requireRole(['ADMIN', 'VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const filters = alumniFilterSchema.parse(req.query);
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (filters.q) {
        params.push(`%${filters.q.toLowerCase()}%`);
        const idx = params.length;
        conditions.push(
          `(LOWER(a.nama_lengkap) LIKE $${idx} OR LOWER(a.instansi) LIKE $${idx} OR LOWER(a.kampus_lembaga) LIKE $${idx} OR LOWER(a.ringkasan_capaian) LIKE $${idx})`,
        );
      }
      if (filters.tahun_lulus && /^[0-9]{4}$/.test(filters.tahun_lulus)) {
        params.push(Number.parseInt(filters.tahun_lulus, 10));
        conditions.push(`a.tahun_lulus = $${params.length}`);
      }
      if (filters.kategori_id) {
        params.push(filters.kategori_id);
        conditions.push(`a.kategori_id = $${params.length}`);
      }
      if (filters.negara_mitra_id) {
        params.push(filters.negara_mitra_id);
        conditions.push(`a.negara_mitra_id = $${params.length}`);
      }
      if (filters.instansi) {
        params.push(filters.instansi);
        conditions.push(`a.instansi = $${params.length}`);
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const [result, yearsRes, instansiRes] = await Promise.all([
        db.query<AlumniRow>(
          `${ALUMNI_SELECT_SQL}
           ${whereSql}
           ORDER BY a.tahun_lulus DESC, a.nama_lengkap ASC`,
          params,
        ),
        db.query<{ tahun_lulus: number }>(
          'SELECT DISTINCT tahun_lulus FROM alumni ORDER BY tahun_lulus DESC',
        ),
        db.query<{ instansi: string }>(
          'SELECT DISTINCT instansi FROM alumni ORDER BY instansi ASC',
        ),
      ]);

      res.status(200).json({
        items: result.rows.map(mapAlumniRow),
        filterOptions: {
          years: yearsRes.rows.map((r) => Number(r.tahun_lulus)),
          instansi: instansiRes.rows.map((r) => r.instansi),
        },
      });
    }),
  );

  // Create/Update/Delete restricted strictly to ADMIN
  router.post(
    '/',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const payload = alumniBodySchema.parse(req.body);
      const id = randomUUID();

      const created = await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO alumni (
             id, nama_lengkap, instansi, kategori_id, negara_mitra_id,
             kampus_lembaga, tahun_lulus, ringkasan_capaian, tampil_publik, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            id,
            payload.nama_lengkap,
            payload.instansi,
            payload.kategori_id ?? null,
            payload.negara_mitra_id ?? null,
            payload.kampus_lembaga,
            payload.tahun_lulus,
            payload.ringkasan_capaian,
            payload.tampil_publik,
            actor.id,
          ],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ALUMNI_CREATED',
          entityType: 'alumni',
          entityId: id,
          summary: `Menambahkan data alumni ${payload.nama_lengkap} (${payload.tahun_lulus})`,
          details: { tahun_lulus: payload.tahun_lulus, instansi: payload.instansi },
        });

        const rowRes = await tx.query<AlumniRow>(`${ALUMNI_SELECT_SQL} WHERE a.id = $1 LIMIT 1`, [
          id,
        ]);
        return mapAlumniRow(rowRes.rows[0]);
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
      const payload = alumniBodySchema.parse(req.body);

      const updated = await db.transaction(async (tx) => {
        const existsRes = await tx.query<{ id: string }>('SELECT id FROM alumni WHERE id = $1', [
          id,
        ]);
        if (!existsRes.rows[0]) {
          throw new AppError(404, 'NOT_FOUND', 'Data alumni tidak ditemukan.');
        }

        await tx.query(
          `UPDATE alumni
           SET nama_lengkap = $2,
               instansi = $3,
               kategori_id = $4,
               negara_mitra_id = $5,
               kampus_lembaga = $6,
               tahun_lulus = $7,
               ringkasan_capaian = $8,
               tampil_publik = $9,
               updated_at = NOW()
           WHERE id = $1`,
          [
            id,
            payload.nama_lengkap,
            payload.instansi,
            payload.kategori_id ?? null,
            payload.negara_mitra_id ?? null,
            payload.kampus_lembaga,
            payload.tahun_lulus,
            payload.ringkasan_capaian,
            payload.tampil_publik,
          ],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ALUMNI_UPDATED',
          entityType: 'alumni',
          entityId: id,
          summary: `Memperbarui data alumni ${payload.nama_lengkap} (${payload.tahun_lulus})`,
          details: { tahun_lulus: payload.tahun_lulus, tampil_publik: payload.tampil_publik },
        });

        const rowRes = await tx.query<AlumniRow>(`${ALUMNI_SELECT_SQL} WHERE a.id = $1 LIMIT 1`, [
          id,
        ]);
        return mapAlumniRow(rowRes.rows[0]);
      });

      res.status(200).json(updated);
    }),
  );

  router.delete(
    '/:id',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);

      await db.transaction(async (tx) => {
        const delRes = await tx.query<{ id: string; nama_lengkap: string }>(
          'DELETE FROM alumni WHERE id = $1 RETURNING id, nama_lengkap',
          [id],
        );
        const deleted = delRes.rows[0];
        if (!deleted) {
          throw new AppError(404, 'NOT_FOUND', 'Data alumni tidak ditemukan.');
        }

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'ALUMNI_DELETED',
          entityType: 'alumni',
          entityId: id,
          summary: `Menghapus data alumni ${deleted.nama_lengkap}`,
          details: {},
        });
      });

      res.status(200).json({ ok: true });
    }),
  );

  return router;
}
