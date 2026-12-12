import { Router } from 'express';
import { z } from 'zod';
import type { AuditLogDTO } from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler } from '../middleware/security';

const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  action: z.string().trim().min(1).max(60).optional(),
});

interface AuditLogRow {
  id: number | string;
  correlation_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details_json: Record<string, unknown>;
  created_at: Date | string;
}

export function createAuditLogsRouter(db: DbAdapter): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requireRole(['ADMIN', 'PIMPINAN']),
    asyncHandler(async (req, res) => {
      const { page, limit, action } = auditQuerySchema.parse(req.query);
      const offset = (page - 1) * limit;

      const whereSql = action ? 'WHERE l.action = $1' : '';
      const countParams: unknown[] = action ? [action] : [];

      const countRes = await db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM log_aktivitas l ${whereSql}`,
        countParams,
      );
      const total = countRes.rows[0]?.total ?? 0;

      const listParams: unknown[] = action ? [action, limit, offset] : [limit, offset];
      const limitParam = action ? '$2' : '$1';
      const offsetParam = action ? '$3' : '$2';

      const rowsRes = await db.query<AuditLogRow>(
        `SELECT
           l.id,
           l.correlation_id,
           l.actor_id,
           u.full_name AS actor_name,
           l.actor_role,
           l.action,
           l.entity_type,
           l.entity_id,
           l.summary,
           l.details_json,
           l.created_at
         FROM log_aktivitas l
         LEFT JOIN users u ON u.id = l.actor_id
         ${whereSql}
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        listParams,
      );

      const items: AuditLogDTO[] = rowsRes.rows.map((row) => ({
        id: typeof row.id === 'number' ? row.id : String(row.id),
        correlation_id: row.correlation_id,
        actor_id: row.actor_id,
        actor_name: row.actor_name,
        actor_role: row.actor_role,
        action: row.action,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        summary: row.summary,
        details_json: row.details_json ?? {},
        created_at:
          row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      }));

      res.status(200).json({ items, total, page, limit });
    }),
  );

  return router;
}
