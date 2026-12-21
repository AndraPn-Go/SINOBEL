import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { INTERNAL_ROLE_CODES } from '../../shared/constants';
import { maskNipOfficer } from '../../shared/privacy';
import type { PicOptionDTO, RoleCode, UserAdminDTO } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';
import { recordAuditLog } from '../services/audit';
import { hashPassword } from '../services/password';

const uuidParamSchema = z.object({
  id: z.string().uuid('ID pengguna tidak valid.'),
});

const nipSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{18}$/, 'NIP petugas harus tepat 18 digit angka.');

const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username minimal 3 karakter.')
  .max(60, 'Username maksimal 60 karakter.')
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    'Username hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung.',
  );

const passwordSchema = z
  .string()
  .min(8, 'Kata sandi minimal 8 karakter.')
  .max(200, 'Kata sandi maksimal 200 karakter.')
  .refine((v) => v.replace(/\s+/g, '').length >= 8, {
    message: 'Kata sandi minimal 8 karakter non-spasi.',
  });

const createUserSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  full_name: z.string().trim().min(1, 'Nama lengkap wajib diisi.').max(120),
  nip_petugas: nipSchema,
  jabatan: z.string().trim().min(1, 'Jabatan wajib diisi.').max(120),
  role: z.enum(INTERNAL_ROLE_CODES, {
    errorMap: () => ({ message: 'Peran pengguna harus ADMIN, VERIFIKATOR, atau PIMPINAN.' }),
  }),
  is_active: z.boolean().optional().default(true),
});

const updateUserSchema = z
  .object({
    username: usernameSchema.optional(),
    password: passwordSchema.optional(),
    full_name: z.string().trim().min(1, 'Nama lengkap tidak boleh kosong.').max(120).optional(),
    nip_petugas: nipSchema.optional(),
    jabatan: z.string().trim().min(1, 'Jabatan tidak boleh kosong.').max(120).optional(),
    role: z
      .enum(INTERNAL_ROLE_CODES, {
        errorMap: () => ({ message: 'Peran pengguna harus ADMIN, VERIFIKATOR, atau PIMPINAN.' }),
      })
      .optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: 'Minimal satu field pengguna harus diperbarui.',
  });

interface UserRow {
  id: string;
  username: string;
  password_hash?: string;
  role_id?: number;
  role_code: RoleCode;
  role_name: string;
  full_name: string;
  nip_petugas: string | null;
  jabatan: string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapUserAdminRow(row: UserRow): UserAdminDTO {
  return {
    id: row.id,
    username: row.username,
    role: row.role_code,
    role_name: row.role_name,
    full_name: row.full_name,
    nip_petugas: row.nip_petugas ?? '',
    nip_petugas_masked: maskNipOfficer(row.nip_petugas),
    jabatan: row.jabatan,
    is_active: Boolean(row.is_active),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

export function createUsersRouter(db: DbAdapter): Router {
  const router = Router();

  // MUST be registered BEFORE parameterized /:id routes
  router.get(
    '/pic-options',
    requireAuth,
    requireRole(['PIMPINAN', 'ADMIN']),
    asyncHandler(async (_req, res) => {
      const result = await db.query<PicOptionDTO>(
        `SELECT u.id, u.full_name, u.jabatan
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE r.code = 'VERIFIKATOR' AND u.is_active = TRUE
         ORDER BY u.full_name ASC`,
      );

      res.status(200).json({
        items: result.rows.map((row) => ({
          id: row.id,
          full_name: row.full_name,
          jabatan: row.jabatan,
        })),
      });
    }),
  );

  router.get(
    '/',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (_req, res) => {
      const result = await db.query<UserRow>(
        `SELECT
           u.id,
           u.username,
           r.code AS role_code,
           r.name AS role_name,
           u.full_name,
           u.nip_petugas,
           u.jabatan,
           u.is_active,
           u.created_at,
           u.updated_at
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         ORDER BY u.created_at ASC, u.username ASC`,
      );

      res.status(200).json({ items: result.rows.map(mapUserAdminRow) });
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const payload = createUserSchema.parse(req.body);
      const id = randomUUID();
      const passwordHash = hashPassword(payload.password);

      const created = await db.transaction(async (tx) => {
        const roleRes = await tx.query<{ id: number; code: RoleCode; name: string }>(
          'SELECT id, code, name FROM roles WHERE code = $1 LIMIT 1',
          [payload.role],
        );
        const roleRow = roleRes.rows[0];
        if (!roleRow) {
          throw new AppError(422, 'INVALID_ROLE', 'Peran pengguna tidak ditemukan.');
        }

        const insertRes = await tx.query<{
          id: string;
          username: string;
          full_name: string;
          nip_petugas: string;
          jabatan: string;
          is_active: boolean;
          created_at: Date | string;
          updated_at: Date | string;
        }>(
          `INSERT INTO users (
             id, role_id, username, password_hash, full_name, nip_petugas, jabatan, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, username, full_name, nip_petugas, jabatan, is_active, created_at, updated_at`,
          [
            id,
            roleRow.id,
            payload.username,
            passwordHash,
            payload.full_name,
            payload.nip_petugas,
            payload.jabatan,
            payload.is_active,
          ],
        );

        const row = insertRes.rows[0];
        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'USER_CREATED',
          entityType: 'users',
          entityId: row.id,
          summary: `Membuat akun internal ${row.username} dengan peran ${roleRow.code}`,
          details: {
            username: row.username,
            role: roleRow.code,
            is_active: row.is_active,
            nip_petugas_masked: maskNipOfficer(row.nip_petugas),
          },
        });

        return mapUserAdminRow({
          ...row,
          role_code: roleRow.code,
          role_name: roleRow.name,
        });
      });

      res.status(201).json(created);
    }),
  );

  const handleUpdateUser = asyncHandler(async (req, res) => {
    const actor = req.authUser!;
    const { id } = uuidParamSchema.parse(req.params);
    const payload = updateUserSchema.parse(req.body);

    const updated = await db.transaction(async (tx) => {
      // Lock the target user and all active ADMIN rows in deterministic u.id order
      // to prevent both TOCTOU races and lock-order deadlocks under READ COMMITTED.
      const lockedRes = await tx.query<UserRow & { password_hash: string; role_id: number }>(
        `SELECT
           u.id,
           u.username,
           u.password_hash,
           u.role_id,
           r.code AS role_code,
           r.name AS role_name,
           u.full_name,
           u.nip_petugas,
           u.jabatan,
           u.is_active,
           u.created_at,
           u.updated_at
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.id = $1 OR (r.code = 'ADMIN' AND u.is_active = TRUE)
         ORDER BY u.id ASC
         FOR UPDATE OF u`,
        [id],
      );

      const target = lockedRes.rows.find((row) => row.id === id);
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
      }

      const nextIsActive = payload.is_active ?? Boolean(target.is_active);
      const nextRoleCode = payload.role ?? target.role_code;

      if (
        target.role_code === 'ADMIN' &&
        Boolean(target.is_active) &&
        (!nextIsActive || nextRoleCode !== 'ADMIN')
      ) {
        const otherActiveAdmins = lockedRes.rows.filter(
          (row) => row.id !== target.id && row.role_code === 'ADMIN' && Boolean(row.is_active),
        );

        if (otherActiveAdmins.length === 0) {
          throw new AppError(
            409,
            'LAST_ADMIN_PROTECTED',
            'Tidak dapat menonaktifkan atau menurunkan peran satu-satunya Administrator aktif.',
          );
        }
      }

      if (target.id === actor.id && payload.is_active === false) {
        throw new AppError(
          409,
          'SELF_ACTION_FORBIDDEN',
          'Administrator tidak dapat menonaktifkan akun sendiri.',
        );
      }

      if (target.id === actor.id && payload.role !== undefined && payload.role !== 'ADMIN') {
        throw new AppError(
          409,
          'SELF_ACTION_FORBIDDEN',
          'Administrator tidak dapat menurunkan peran akun sendiri.',
        );
      }

      let nextRoleId = target.role_id;
      let nextRoleName = target.role_name;
      if (nextRoleCode !== target.role_code) {
        const roleRes = await tx.query<{ id: number; name: string }>(
          'SELECT id, name FROM roles WHERE code = $1 LIMIT 1',
          [nextRoleCode],
        );
        const roleRow = roleRes.rows[0];
        if (!roleRow) {
          throw new AppError(422, 'INVALID_ROLE', 'Peran pengguna tidak ditemukan.');
        }
        nextRoleId = roleRow.id;
        nextRoleName = roleRow.name;
      }

      const nextUsername = payload.username ?? target.username;
      const nextPasswordHash = payload.password
        ? hashPassword(payload.password)
        : target.password_hash;
      const nextFullName = payload.full_name ?? target.full_name;
      const nextNip = payload.nip_petugas ?? target.nip_petugas;
      const nextJabatan = payload.jabatan ?? target.jabatan;

      const updateRes = await tx.query<{
        id: string;
        username: string;
        full_name: string;
        nip_petugas: string;
        jabatan: string;
        is_active: boolean;
        created_at: Date | string;
        updated_at: Date | string;
      }>(
        `UPDATE users
         SET
           role_id = $1,
           username = $2,
           password_hash = $3,
           full_name = $4,
           nip_petugas = $5,
           jabatan = $6,
           is_active = $7,
           updated_at = NOW()
         WHERE id = $8
         RETURNING id, username, full_name, nip_petugas, jabatan, is_active, created_at, updated_at`,
        [
          nextRoleId,
          nextUsername,
          nextPasswordHash,
          nextFullName,
          nextNip,
          nextJabatan,
          nextIsActive,
          target.id,
        ],
      );

      if (!nextIsActive) {
        await tx.query(
          `UPDATE user_sessions
           SET revoked_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [target.id],
        );
      } else if (payload.password !== undefined) {
        if (target.id === actor.id && req.sessionTokenHash) {
          await tx.query(
            `UPDATE user_sessions
             SET revoked_at = NOW()
             WHERE user_id = $1 AND revoked_at IS NULL AND token_hash <> $2`,
            [target.id, req.sessionTokenHash],
          );
        } else {
          await tx.query(
            `UPDATE user_sessions
             SET revoked_at = NOW()
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [target.id],
          );
        }
      }

      const row = updateRes.rows[0];
      await recordAuditLog(tx, {
        correlationId: req.correlationId,
        actorId: actor.id,
        actorRole: actor.role,
        action: 'USER_UPDATED',
        entityType: 'users',
        entityId: row.id,
        summary: `Memperbarui akun internal ${row.username} (${nextRoleCode})`,
        details: {
          username: row.username,
          role: nextRoleCode,
          is_active: row.is_active,
          password_changed: Boolean(payload.password),
          nip_petugas_masked: maskNipOfficer(row.nip_petugas),
        },
      });

      return mapUserAdminRow({
        ...row,
        role_code: nextRoleCode,
        role_name: nextRoleName,
      });
    });

    res.status(200).json(updated);
  });

  router.put('/:id', requireAuth, requireRole(['ADMIN']), handleUpdateUser);
  router.patch('/:id', requireAuth, requireRole(['ADMIN']), handleUpdateUser);

  return router;
}
