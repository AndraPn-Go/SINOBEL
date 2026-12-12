import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SCHOLARSHIP_CATEGORIES } from '../../shared/constants';
import { loadConfig } from '../../server/config';
import { createDbAdapter, type DbAdapter } from '../../server/db/adapter';
import { runMigrations } from '../../server/db/migrate';
import { resetDatabase } from '../../server/db/reset';
import { seedDatabase } from '../../server/db/seed';
import { recordAuditLog } from '../../server/services/audit';
import { hashPassword, verifyPassword } from '../../server/services/password';

const tempDirs: string[] = [];
const openAdapters: DbAdapter[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (openAdapters.length > 0) {
    const adapter = openAdapters.pop();
    if (adapter) {
      await adapter.close();
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Dual-Adapter, migration, seed, and append-only audit', () => {
  it('falls back to PGlite when DATABASE_URL is empty, applies 001_init.sql, and seeds 6 categories + dummy PDFs', async () => {
    const tempRoot = createTempDir('sinobel-db-test-');
    const pgliteDataDir = path.join(tempRoot, 'pglite');
    const uploadDir = path.join(tempRoot, 'uploads');

    const config = loadConfig({
      DATABASE_URL: '',
      DB_DRIVER: 'auto',
      DB_FALLBACK_PGLITE: 'true',
      PGLITE_DATA_DIR: pgliteDataDir,
      UPLOAD_DIR: uploadDir,
    });

    const db = await createDbAdapter(config);
    openAdapters.push(db);

    expect(db.driver).toBe('pglite');
    const health = await db.healthCheck();
    expect(health.ok).toBe(true);
    expect(health.driver).toBe('pglite');

    await runMigrations(db);
    // Re-running migrations must be idempotent
    await runMigrations(db);

    const tablesRes = await db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const tableNames = tablesRes.rows.map((r) => r.table_name);
    for (const requiredTable of [
      'roles',
      'users',
      'kategori',
      'negara_mitra',
      'nominasi',
      'log_aktivitas',
      'user_sessions',
    ]) {
      expect(tableNames).toContain(requiredTable);
    }

    await seedDatabase(db, uploadDir);

    const roleCount = await db.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM roles');
    expect(roleCount.rows[0].cnt).toBe(3);

    const usersRes = await db.query<{ username: string; password_hash: string }>(
      'SELECT username, password_hash FROM users ORDER BY username',
    );
    expect(usersRes.rows).toHaveLength(4);
    const adminRow = usersRes.rows.find((u) => u.username === 'admin');
    expect(adminRow).toBeDefined();
    expect(verifyPassword('AdminKtln!2026', adminRow!.password_hash)).toBe(true);

    const kategoriRes = await db.query<{ jenis_dokumen: string }>(
      'SELECT jenis_dokumen FROM kategori',
    );
    expect(kategoriRes.rows).toHaveLength(6);
    expect(kategoriRes.rows.map((k) => k.jenis_dokumen).sort()).toEqual(
      [...SCHOLARSHIP_CATEGORIES].sort(),
    );

    const negaraRes = await db.query<{ skema_kemitraan: string }>(
      'SELECT skema_kemitraan FROM negara_mitra',
    );
    expect(negaraRes.rows).toHaveLength(8);
    expect(negaraRes.rows.some((n) => n.skema_kemitraan === 'BILATERAL')).toBe(true);
    expect(negaraRes.rows.some((n) => n.skema_kemitraan === 'MULTILATERAL')).toBe(true);

    const nominasiRes = await db.query<{
      instansi_pengusul: string;
      status_alur: string;
      pdf_storage_key: string;
      pdf_sha256: string;
      pdf_size_bytes: number;
    }>(
      'SELECT instansi_pengusul, status_alur, pdf_storage_key, pdf_sha256, pdf_size_bytes FROM nominasi',
    );
    expect(nominasiRes.rows).toHaveLength(12);
    expect(nominasiRes.rowCount).toBe(nominasiRes.rows.length);

    const distinctAgencies = new Set(nominasiRes.rows.map((n) => n.instansi_pengusul));
    expect(distinctAgencies.size).toBeGreaterThanOrEqual(10);

    for (const row of nominasiRes.rows) {
      const pdfPath = path.join(uploadDir, row.pdf_storage_key);
      expect(fs.existsSync(pdfPath)).toBe(true);
      const buf = fs.readFileSync(pdfPath);
      expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(buf.length).toBe(row.pdf_size_bytes);
      const digest = createHash('sha256').update(buf).digest('hex');
      expect(digest).toBe(row.pdf_sha256);
    }

    // Reset must work cleanly even with append-only trigger on log_aktivitas
    await resetDatabase(db, uploadDir);
    const resetNominasiCount = await db.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM nominasi',
    );
    expect(resetNominasiCount.rows[0].cnt).toBe(12);
  }, 30_000);

  it('blocks UPDATE and DELETE on log_aktivitas via PostgreSQL trigger and scrubs NIP in audit logs', async () => {
    const tempRoot = createTempDir('sinobel-audit-test-');
    const config = loadConfig({
      DATABASE_URL: '',
      DB_DRIVER: 'pglite',
      DB_FALLBACK_PGLITE: 'true',
      PGLITE_DATA_DIR: path.join(tempRoot, 'pglite'),
      UPLOAD_DIR: path.join(tempRoot, 'uploads'),
    });

    const db = await createDbAdapter(config);
    openAdapters.push(db);
    await runMigrations(db);

    await db.transaction(async (tx) => {
      await recordAuditLog(tx, {
        actorId: null,
        actorRole: 'ADMIN',
        action: 'TEST_EVENT',
        entityType: 'nominasi',
        entityId: 'test-1',
        summary: 'Uji audit untuk NIP 199103152019031003 oleh admin',
        details: { rawNip: '199103152019031003', password: 'secret-value' },
      });
    });

    const logs = await db.query<{ id: string; summary: string; details_json: Record<string, unknown> }>(
      `SELECT id, summary, details_json FROM log_aktivitas WHERE action = 'TEST_EVENT'`,
    );
    expect(logs.rows).toHaveLength(1);
    expect(logs.rows[0].summary).not.toContain('199103152019031003');
    expect(logs.rows[0].summary).toContain('**************1003');
    expect(JSON.stringify(logs.rows[0].details_json)).not.toContain('199103152019031003');
    expect(JSON.stringify(logs.rows[0].details_json)).not.toContain('secret-value');

    await expect(
      db.query(`UPDATE log_aktivitas SET summary = 'x' WHERE action = 'TEST_EVENT'`),
    ).rejects.toThrow(/append-only/i);

    await expect(
      db.query(`DELETE FROM log_aktivitas WHERE action = 'TEST_EVENT'`),
    ).rejects.toThrow(/append-only/i);
  }, 30_000);

  it('rejects when dbDriver is pg, DATABASE_URL is empty, and dbFallbackPglite is false', async () => {
    const tempRoot = createTempDir('sinobel-pg-reject-test-');
    const config = loadConfig({
      DATABASE_URL: '',
      DB_DRIVER: 'pg',
      DB_FALLBACK_PGLITE: 'false',
      PGLITE_DATA_DIR: path.join(tempRoot, 'pglite'),
      UPLOAD_DIR: path.join(tempRoot, 'uploads'),
    });

    await expect(createDbAdapter(config)).rejects.toThrow(/DATABASE_URL/i);
  });

  it('hashes and verifies passwords using crypto.scrypt + timingSafeEqual', () => {
    const h = hashPassword('AdminKTLN!2026');
    expect(h).not.toContain('AdminKTLN!2026');
    expect(verifyPassword('AdminKTLN!2026', h)).toBe(true);
    expect(verifyPassword('salah', h)).toBe(false);
    expect(verifyPassword('AdminKTLN!2026', 'malformed-hash')).toBe(false);
  });
});
