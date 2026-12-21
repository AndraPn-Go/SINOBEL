import { randomUUID } from 'node:crypto';
import type { RoleCode } from '../../shared/types';
import type { DbExecutor } from '../db/adapter';

export type NotificationCategory =
  | 'PENGAJUAN'
  | 'VERIFIKASI'
  | 'REVISI'
  | 'DISPOSISI'
  | 'PENGESAHAN'
  | 'PENOLAKAN'
  | 'SISTEM';

export interface NotificationPayload {
  title: string;
  message: string;
  category: NotificationCategory;
  linkPath?: string | null;
}

export async function createNotificationForUser(
  tx: DbExecutor,
  userId: string | null | undefined,
  payload: NotificationPayload,
): Promise<void> {
  if (!userId) return;
  await tx.query(
    `INSERT INTO notifikasi (id, user_id, title, message, category, link_path)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      randomUUID(),
      userId,
      payload.title.slice(0, 160),
      payload.message,
      payload.category,
      payload.linkPath ?? null,
    ],
  );
}

export async function createNotificationsForRoles(
  tx: DbExecutor,
  roles: readonly RoleCode[],
  payload: NotificationPayload,
  excludeUserIds: readonly string[] = [],
): Promise<void> {
  if (roles.length === 0) return;
  const usersRes = await tx.query<{ id: string }>(
    `SELECT u.id
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     WHERE u.is_active = TRUE
       AND r.code = ANY($1::text[])`,
    [roles],
  );
  const excluded = new Set(excludeUserIds);
  for (const row of usersRes.rows) {
    if (excluded.has(row.id)) continue;
    await createNotificationForUser(tx, row.id, payload);
  }
}
