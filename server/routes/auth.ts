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
import { verifyPassword } from '../services/password';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username wajib diisi.').max(60),
  password: z.string().min(1, 'Kata sandi wajib diisi.').max(200),
});

interface LoginUserRow {
  id: string;
  username: string;
  password_hash: string;
  full_name: string;
  nip_petugas: string;
  jabatan: string;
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
      const { username, password } = loginSchema.parse(req.body);

      const userRes = await db.query<LoginUserRow>(
        `SELECT
           u.id,
           u.username,
           u.password_hash,
           u.full_name,
           u.nip_petugas,
           u.jabatan,
           u.is_active,
           r.code AS role_code,
           r.name AS role_name
         FROM users u
         INNER JOIN roles r ON r.id = u.role_id
         WHERE u.username = $1
         LIMIT 1`,
        [username],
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
            entityId: user?.id ?? username,
            summary: `Gagal masuk untuk akun ${username}`,
            details: { username, reason: failureReason },
          });
        });

        throw new AppError(401, 'INVALID_CREDENTIALS', 'Username atau kata sandi tidak valid.');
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
        role: user.role_code,
        role_name: user.role_name,
        full_name: user.full_name,
        nip_petugas_masked: maskNipOfficer(user.nip_petugas),
        jabatan: user.jabatan,
        is_active: user.is_active,
      };

      res.cookie(SESSION_COOKIE_NAME, rawToken, buildSessionCookieOptions(config));
      res.status(200).json(authUser);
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
