import { randomUUID } from 'node:crypto';
import { maskNipOfficer, scrubSensitiveText } from '../../shared/privacy';
import type { DbExecutor } from '../db/adapter';

export interface AuditEntryInput {
  correlationId?: string;
  actorId?: string | null;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN = /(password|secret|token)/i;
const NIP_KEY_PATTERN = /^nip(_peserta|_petugas)?$/i;

function sanitizeDetailsValue(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEY_PATTERN.test(key)) {
    return '[REDACTED]';
  }
  if (typeof value === 'string') {
    if (key && NIP_KEY_PATTERN.test(key)) {
      return maskNipOfficer(value);
    }
    return scrubSensitiveText(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDetailsValue(item));
  }
  if (value !== null && typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      sanitized[k] = sanitizeDetailsValue(v, k);
    }
    return sanitized;
  }
  return value;
}

export async function recordAuditLog(tx: DbExecutor, entry: AuditEntryInput): Promise<void> {
  const correlationId = entry.correlationId ?? randomUUID();
  const safeSummary = scrubSensitiveText(entry.summary);
  const safeDetails = sanitizeDetailsValue(entry.details ?? {}) as Record<string, unknown>;

  await tx.query(
    `INSERT INTO log_aktivitas (
       correlation_id,
       actor_id,
       actor_role,
       action,
       entity_type,
       entity_id,
       summary,
       details_json
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      correlationId,
      entry.actorId ?? null,
      entry.actorRole,
      entry.action,
      entry.entityType,
      entry.entityId,
      safeSummary,
      JSON.stringify(safeDetails),
    ],
  );
}
