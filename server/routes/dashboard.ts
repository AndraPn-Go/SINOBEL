import { Router } from 'express';
import { INTERNAL_ROLE_CODES } from '../../shared/constants';
import { scrubSensitiveText } from '../../shared/privacy';
import type {
  AuditLogDTO,
  DashboardStatsDTO,
  ScholarshipCategoryType,
  SkemaKemitraan,
} from '../../shared/types';
import type { DbAdapter } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { asyncHandler, recordQueryTimingHeader } from '../middleware/security';

interface KpiCountsRow {
  total_nominasi: number;
  terverifikasi: number;
  perlu_revisi: number;
  disahkan: number;
  ditolak: number;
}

interface DisposisiCountsRow {
  belum: number;
  baru: number;
  diproses: number;
  selesai: number;
}

interface CategoryBreakdownRow {
  kategori_id: string;
  nama_program: string;
  jenis_dokumen: ScholarshipCategoryType;
  kuota_tahunan: number;
  total: number;
}

interface TopCountryRow {
  negara_mitra_id: string;
  nama_negara: string;
  skema_kemitraan: SkemaKemitraan;
  total: number;
}

interface RecentLogRow {
  id: number | string;
  correlation_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details_json: Record<string, unknown> | null;
  created_at: Date | string;
}

export function createDashboardRouter(db: DbAdapter): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requireRole(INTERNAL_ROLE_CODES),
    asyncHandler(async (_req, res) => {
      const startMs = performance.now();

      const [kpiRes, dupRes, disposisiRes, kategoriRes, negaraRes, logsRes] = await Promise.all([
        db.query<KpiCountsRow>(
          `SELECT
             COUNT(*)::int AS total_nominasi,
             COUNT(*) FILTER (WHERE status_alur = 'TERVERIFIKASI')::int AS terverifikasi,
             COUNT(*) FILTER (WHERE status_alur = 'PERLU_REVISI')::int AS perlu_revisi,
             COUNT(*) FILTER (WHERE status_alur = 'DISAHKAN')::int AS disahkan,
             COUNT(*) FILTER (WHERE status_alur = 'DITOLAK')::int AS ditolak
           FROM nominasi
           WHERE deleted_at IS NULL`,
        ),
        db.query<{ total: number }>(
          `SELECT COUNT(*)::int AS total
           FROM log_aktivitas
           WHERE action = 'DUPLICATE_BLOCKED'`,
        ),
        db.query<DisposisiCountsRow>(
          `SELECT
             COUNT(*) FILTER (WHERE disposisi_status = 'BELUM')::int AS belum,
             COUNT(*) FILTER (WHERE disposisi_status = 'BARU')::int AS baru,
             COUNT(*) FILTER (WHERE disposisi_status = 'DIPROSES')::int AS diproses,
             COUNT(*) FILTER (WHERE disposisi_status = 'SELESAI')::int AS selesai
           FROM nominasi
           WHERE deleted_at IS NULL`,
        ),
        db.query<CategoryBreakdownRow>(
          `SELECT
             k.id AS kategori_id,
             k.nama_program,
             k.jenis_dokumen,
             k.kuota_tahunan::int AS kuota_tahunan,
             COUNT(n.id)::int AS total
           FROM kategori k
           LEFT JOIN nominasi n
             ON n.kategori_id = k.id
             AND n.deleted_at IS NULL
           WHERE k.is_active = TRUE
           GROUP BY k.id, k.nama_program, k.jenis_dokumen, k.kuota_tahunan, k.kode_kategori
           ORDER BY total DESC, k.kode_kategori ASC`,
        ),
        db.query<TopCountryRow>(
          `SELECT
             nm.id AS negara_mitra_id,
             nm.nama_negara,
             nm.skema_kemitraan,
             COUNT(n.id)::int AS total
           FROM negara_mitra nm
           INNER JOIN nominasi n
             ON n.negara_mitra_id = nm.id
             AND n.deleted_at IS NULL
           GROUP BY nm.id, nm.nama_negara, nm.skema_kemitraan
           ORDER BY total DESC, nm.nama_negara ASC
           LIMIT 5`,
        ),
        db.query<RecentLogRow>(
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
           ORDER BY l.created_at DESC, l.id DESC
           LIMIT 10`,
        ),
      ]);

      const kpiRow = kpiRes.rows[0];
      const dupCount = Number(dupRes.rows[0]?.total ?? 0);
      const dispRow = disposisiRes.rows[0];

      const recentLogs: AuditLogDTO[] = logsRes.rows.map((row) => ({
        id: typeof row.id === 'number' ? row.id : String(row.id),
        correlation_id: row.correlation_id,
        actor_id: row.actor_id,
        actor_name: row.actor_name,
        actor_role: row.actor_role,
        action: row.action,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        summary: scrubSensitiveText(row.summary),
        details_json: row.details_json ?? {},
        created_at:
          row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      }));

      const payload: DashboardStatsDTO = {
        kpi: {
          total_nominasi: Number(kpiRow?.total_nominasi ?? 0),
          terverifikasi: Number(kpiRow?.terverifikasi ?? 0),
          perlu_revisi: Number(kpiRow?.perlu_revisi ?? 0),
          disahkan: Number(kpiRow?.disahkan ?? 0),
          ditolak: Number(kpiRow?.ditolak ?? 0),
          duplicate_blocked: dupCount,
        },
        by_kategori: kategoriRes.rows.map((row) => ({
          kategori_id: row.kategori_id,
          nama_program: row.nama_program,
          jenis_dokumen: row.jenis_dokumen,
          kuota_tahunan: Number(row.kuota_tahunan),
          total: Number(row.total),
        })),
        by_disposisi: {
          BELUM: Number(dispRow?.belum ?? 0),
          BARU: Number(dispRow?.baru ?? 0),
          DIPROSES: Number(dispRow?.diproses ?? 0),
          SELESAI: Number(dispRow?.selesai ?? 0),
        },
        top_negara: negaraRes.rows.map((row) => ({
          negara_mitra_id: row.negara_mitra_id,
          nama_negara: row.nama_negara,
          skema_kemitraan: row.skema_kemitraan,
          total: Number(row.total),
        })),
        recent_logs: recentLogs,
      };

      recordQueryTimingHeader(res, startMs, 'GET /api/dashboard');
      res.status(200).json(payload);
    }),
  );

  return router;
}
