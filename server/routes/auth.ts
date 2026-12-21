import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { maskNipOfficer } from '../../shared/privacy';
import type { AuthUserDTO, RoleCode } from '../../shared/types';
import type { AppConfig } from '../config';
import type { DbAdapter } from '../db/adapter';
import {
  buildSessionCookieOptions,
  clearSessionCookie,
  createSessionToken,
  hashSessionToken,
  requireAuth,
  SESSION_COOKIE_NAME,
} from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';
import { recordAuditLog } from '../services/audit';
import { hashPassword, verifyPassword } from '../services/password';

const loginSchema = z
  .object({
    username: z.string().trim().min(1, 'Username wajib diisi.').max(160).optional(),
    email: z.string().trim().email('Format email tidak valid.').max(160).optional(),
    password: z.string().min(1, 'Kata sandi wajib diisi.').max(200),
  })
  .refine((data) => Boolean(data.username || data.email), {
    message: 'Username atau email wajib diisi.',
  });

const registerPesertaSchema = z.object({
  email: z.string().trim().email('Format email tidak valid.').max(160),
  password: z
    .string()
    .min(8, 'Kata sandi minimal 8 karakter.')
    .max(200, 'Kata sandi maksimal 200 karakter.')
    .refine((v) => v.replace(/\s+/g, '').length >= 8, {
      message: 'Kata sandi minimal 8 karakter non-spasi.',
    }),
});

interface LoginUserRow {
  id: string;
  username: string;
  email: string | null;
  password_hash: string;
  full_name: string;
  nip_petugas: string | null;
  jabatan: string;
  no_wa: string | null;
  avatar_storage_key: string | null;
  is_active: boolean;
  role_code: RoleCode;
  role_name: string;
}

interface LogoutSessionRow {
  user_id: string;
  username: string;
  role_code: RoleCode;
}

export function createAuthRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();

  router.post(
    '/login',
    asyncHandler(async (req, res) => {
      const parsedLogin = loginSchema.parse(req.body);
      const loginIdentifier = (parsedLogin.email ?? parsedLogin.username ?? '').trim();
      const { password } = parsedLogin;

      const userRes = await db.query<LoginUserRow>(
        `SELECT
           u.id,
           u.username,
           u.email,
           u.password_hash,
           u.full_name,
           u.nip_petugas,
           u.jabatan,
           u.no_wa,
           u.avatar_storage_key,
           u.is_active,
           r.code AS role_code,
           r.name AS role_name
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE ${parsedLogin.email ? 'LOWER(u.email) = LOWER($1)' : 'u.username = $1'}
         LIMIT 1`,
        [loginIdentifier],
      );

      const user = userRes.rows[0];
      const passwordValid = user ? verifyPassword(password, user.password_hash) : false;

      if (!user || !user.is_active || !passwordValid) {
        const failureReason = !user
          ? 'UNKNOWN_USER'
          : !user.is_active
            ? 'INACTIVE_USER'
            : 'INVALID_PASSWORD';

        await db.transaction(async (tx) => {
          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: user?.id ?? null,
            actorRole: user?.role_code ?? 'ANONYMOUS',
            action: 'AUTH_FAILED',
            entityType: 'auth',
            entityId: user?.id ?? loginIdentifier,
            summary: `Gagal masuk untuk akun ${loginIdentifier}`,
            details: { identifier: loginIdentifier, reason: failureReason },
          });
        });

        throw new AppError(
          401,
          'INVALID_CREDENTIALS',
          parsedLogin.email ? 'Email atau kata sandi tidak valid.' : 'Username atau kata sandi tidak valid.',
        );
      }

      const { rawToken, tokenHash } = createSessionToken();
      const expiresAtIso = new Date(
        Date.now() + config.sessionAbsoluteHours * 60 * 60 * 1000,
      ).toISOString();

      await db.transaction(async (tx) => {
        await tx.query(
          `INSERT INTO user_sessions (token_hash, user_id, expires_at, last_activity_at)
           VALUES ($1, $2, $3::timestamptz, NOW())`,
          [tokenHash, user.id, expiresAtIso],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: user.id,
          actorRole: user.role_code,
          action: 'AUTH_LOGIN',
          entityType: 'auth',
          entityId: user.id,
          summary: `Pengguna ${user.username} (${user.role_code}) masuk ke sistem`,
          details: { username: user.username, role: user.role_code },
        });
      });

      const authUser: AuthUserDTO = {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role_code,
        role_name: user.role_name,
        full_name: user.full_name,
        nip_petugas_masked: maskNipOfficer(user.nip_petugas),
        jabatan: user.jabatan,
        no_wa: user.no_wa,
        has_avatar: Boolean(user.avatar_storage_key),
        avatar_url: user.avatar_storage_key
          ? `/api/peserta/profile/avatar?v=${encodeURIComponent(user.avatar_storage_key)}`
          : null,
        is_active: user.is_active,
      };

      res.cookie(SESSION_COOKIE_NAME, rawToken, buildSessionCookieOptions(config));
      res.status(200).json(authUser);
    }),
  );

  router.post(
    '/register',
    asyncHandler(async (req, res) => {
      const payload = registerPesertaSchema.parse(req.body);
      const normalizedEmail = payload.email.toLowerCase();
      const displayName = normalizedEmail.split('@')[0] || normalizedEmail;
      const userId = randomUUID();
      const passwordHash = hashPassword(payload.password);
      const { rawToken, tokenHash } = createSessionToken();
      const expiresAtIso = new Date(
        Date.now() + config.sessionAbsoluteHours * 60 * 60 * 1000,
      ).toISOString();

      const authUser = await db.transaction(async (tx) => {
        const existingUser = await tx.query<{ id: string }>(
          'SELECT id FROM users WHERE LOWER(COALESCE(email, username)) = $1 LIMIT 1',
          [normalizedEmail],
        );
        if (existingUser.rows[0]) {
          throw new AppError(
            409,
            'EMAIL_TAKEN',
            'Email sudah terdaftar. Silakan masuk atau gunakan email lain.',
          );
        }

        const roleRes = await tx.query<{ id: number; code: RoleCode; name: string }>(
          `SELECT id, code, name FROM roles WHERE code = 'PESERTA' LIMIT 1`,
        );
        const roleRow = roleRes.rows[0];
        if (!roleRow) {
          throw new AppError(500, 'ROLE_NOT_CONFIGURED', 'Peran PESERTA belum tersedia pada skema basis data.');
        }

        await tx.query(
          `INSERT INTO users (
             id, role_id, username, email, password_hash, full_name, nip_petugas, jabatan, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, NULL, $7, TRUE)`,
          [
            userId,
            roleRow.id,
            normalizedEmail,
            normalizedEmail,
            passwordHash,
            displayName,
            'Peserta',
          ],
        );

        await tx.query(
          `INSERT INTO user_sessions (token_hash, user_id, expires_at, last_activity_at)
           VALUES ($1, $2, $3::timestamptz, NOW())`,
          [tokenHash, userId, expiresAtIso],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: userId,
          actorRole: 'PESERTA',
          action: 'AUTH_REGISTER',
          entityType: 'users',
          entityId: userId,
          summary: `Pendaftaran akun peserta ${normalizedEmail}`,
          details: {
            email: normalizedEmail,
            role: 'PESERTA',
          },
        });

        return {
          id: userId,
          username: normalizedEmail,
          email: normalizedEmail,
          role: 'PESERTA' as const,
          role_name: roleRow.name,
          full_name: displayName,
          nip_petugas_masked: '-',
          jabatan: 'Peserta',
          is_active: true,
        } satisfies AuthUserDTO;
      });

      res.cookie(SESSION_COOKIE_NAME, rawToken, buildSessionCookieOptions(config));
      res.status(201).json(authUser);
    }),
  );

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json(req.authUser);
  });

  router.post(
    '/logout',
    asyncHandler(async (req, res) => {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];

      if (typeof rawToken === 'string' && rawToken.trim().length > 0) {
        const tokenHash = hashSessionToken(rawToken);
        const sessionRes = await db.query<LogoutSessionRow>(
          `SELECT s.user_id, u.username, r.code AS role_code
           FROM user_sessions s
           INNER JOIN users u ON u.id = s.user_id
           INNER JOIN roles r ON r.id = u.role_id
           WHERE s.token_hash = $1 AND s.revoked_at IS NULL
           LIMIT 1`,
          [tokenHash],
        );

        const session = sessionRes.rows[0];
        if (session) {
          await db.transaction(async (tx) => {
            await tx.query(
              `UPDATE user_sessions
               SET revoked_at = NOW()
               WHERE token_hash = $1 AND revoked_at IS NULL`,
              [tokenHash],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: session.user_id,
              actorRole: session.role_code,
              action: 'AUTH_LOGOUT',
              entityType: 'auth',
              entityId: session.user_id,
              summary: `Pengguna ${session.username} keluar dari sistem`,
              details: { username: session.username },
            });
          });
        }
      }

      clearSessionCookie(res);
      res.status(200).json({ ok: true });
    }),
  );

  return router;
}
