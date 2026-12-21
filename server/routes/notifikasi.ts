import { Router } from 'express';
import { z } from 'zod';
import type { NotificationCategory, NotificationDTO } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/security';

interface NotificationRow {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  link_path: string | null;
  is_read: boolean;
  read_at: Date | string | null;
  created_at: Date | string;
}

const uuidParamSchema = z.object({
  id: z.string().uuid('ID notifikasi tidak valid.'),
});

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapRow(row: NotificationRow): NotificationDTO {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    message: row.message,
    category: row.category,
    link_path: row.link_path,
    is_read: Boolean(row.is_read),
    read_at: row.read_at ? toIso(row.read_at) : null,
    created_at: toIso(row.created_at),
  };
}

export function createNotifikasiRouter(db: DbAdapter): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const unreadOnly = req.query.unreadOnly === 'true';
      const limitRaw = Number.parseInt(String(req.query.limit ?? '50'), 10);
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 50;

      const [itemsRes, countRes] = await Promise.all([
        db.query<NotificationRow>(
          `SELECT id, user_id, title, message, category, link_path, is_read, read_at, created_at
           FROM notifikasi
           WHERE user_id = $1 ${unreadOnly ? 'AND is_read = FALSE' : ''}
           ORDER BY created_at DESC
           LIMIT $2`,
          [userId, limit],
        ),
        db.query<{ cnt: number }>(
          'SELECT COUNT(*)::int AS cnt FROM notifikasi WHERE user_id = $1 AND is_read = FALSE',
          [userId],
        ),
      ]);

      res.status(200).json({
        items: itemsRes.rows.map(mapRow),
        unreadCount: Number(countRes.rows[0]?.cnt ?? 0),
      });
    }),
  );

  router.patch(
    '/:id/read',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      const { id } = uuidParamSchema.parse(req.params);

      const updateRes = await db.query<NotificationRow>(
        `UPDATE notifikasi
         SET is_read = TRUE,
             read_at = COALESCE(read_at, NOW())
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, title, message, category, link_path, is_read, read_at, created_at`,
        [id, userId],
      );
      const row = updateRes.rows[0];
      if (!row) {
        throw new AppError(404, 'NOT_FOUND', 'Notifikasi tidak ditemukan.');
      }

      res.status(200).json(mapRow(row));
    }),
  );

  router.post(
    '/read-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      const userId = req.authUser!.id;
      await db.query(
        `UPDATE notifikasi
         SET is_read = TRUE,
             read_at = COALESCE(read_at, NOW())
         WHERE user_id = $1 AND is_read = FALSE`,
        [userId],
      );
      res.status(200).json({ ok: true });
    }),
  );

  return router;
}
