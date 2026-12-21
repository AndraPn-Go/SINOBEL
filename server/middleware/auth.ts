import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { maskNipOfficer } from '../../shared/privacy';
import type { AuthUserDTO, RoleCode } from '../../shared/types';
import type { AppConfig } from '../config';
import type { DbAdapter } from '../db/adapter';
import { AppError, asyncHandler } from './security';

export const SESSION_COOKIE_NAME = 'sinobel_session';

export function hashSessionToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export function createSessionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString('hex');
  return { rawToken, tokenHash: hashSessionToken(rawToken) };
}

export function buildSessionCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: false,
    maxAge: config.sessionAbsoluteHours * 60 * 60 * 1000,
  };
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

interface SessionLookupRow {
  token_hash: string;
  revoked_at: string | null;
  remaining_seconds: number;
  idle_seconds: number;
  id: string;
  username: string;
  email: string | null;
  full_name: string;
  nip_petugas: string | null;
  jabatan: string;
  no_wa: string | null;
  avatar_storage_key: string | null;
  is_active: boolean;
  role_code: RoleCode;
  role_name: string;
}

export const requireAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const db = req.app.locals.db as DbAdapter | undefined;
  const config = req.app.locals.config as AppConfig | undefined;
  if (!db || !config) {
    throw new Error('Express app locals db/config are not initialized');
  }

  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawToken !== 'string' || rawToken.trim().length === 0) {
    throw new AppError(401, 'UNAUTHORIZED', 'Autentikasi diperlukan.');
  }

  const tokenHash = hashSessionToken(rawToken);
  const res = await db.query<SessionLookupRow>(
    `SELECT
       s.token_hash,
       s.revoked_at,
       EXTRACT(EPOCH FROM (s.expires_at - NOW()))::double precision AS remaining_seconds,
       EXTRACT(EPOCH FROM (NOW() - s.last_activity_at))::double precision AS idle_seconds,
       u.id,
       u.username,
       u.email,
       u.full_name,
       u.nip_petugas,
       u.jabatan,
       u.no_wa,
       u.avatar_storage_key,
       u.is_active,
       r.code AS role_code,
       r.name AS role_name
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     INNER JOIN roles r ON r.id = u.role_id
     WHERE s.token_hash = $1
     LIMIT 1`,
    [tokenHash],
  );

  const row = res.rows[0];
  if (
    !row ||
    row.revoked_at !== null ||
    !row.is_active ||
    row.remaining_seconds <= 0 ||
    row.idle_seconds > config.sessionIdleMinutes * 60
  ) {
    throw new AppError(401, 'UNAUTHORIZED', 'Sesi tidak valid atau telah berakhir.');
  }

  await db.query(
    `UPDATE user_sessions
     SET last_activity_at = NOW()
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [tokenHash],
  );

  const authUser: AuthUserDTO = {
    id: row.id,
    username: row.username,
    email: row.email,
    role: row.role_code,
    role_name: row.role_name,
    full_name: row.full_name,
    nip_petugas_masked: maskNipOfficer(row.nip_petugas),
    jabatan: row.jabatan,
    no_wa: row.no_wa,
    has_avatar: Boolean(row.avatar_storage_key),
    avatar_url: row.avatar_storage_key
      ? `/api/peserta/profile/avatar?v=${encodeURIComponent(row.avatar_storage_key)}`
      : null,
    is_active: row.is_active,
  };

  req.authUser = authUser;
  req.sessionTokenHash = tokenHash;
  next();
});

export function requireRole(allowedRoles: readonly RoleCode[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.authUser) {
      next(new AppError(401, 'UNAUTHORIZED', 'Autentikasi diperlukan.'));
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki hak akses untuk tindakan ini.'));
      return;
    }
    next();
  };
}
