import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config';
import { createDbAdapter, type DbAdapter } from './adapter';
import { runMigrations } from './migrate';
import { seedDatabase } from './seed';

export async function resetDatabase(db: DbAdapter, uploadDir: string): Promise<void> {
  await db.exec(`
    DROP TRIGGER IF EXISTS trg_log_aktivitas_immutable ON log_aktivitas;
    DROP FUNCTION IF EXISTS prevent_audit_log_mutation();
    DROP TABLE IF EXISTS user_sessions CASCADE;
    DROP TABLE IF EXISTS log_aktivitas CASCADE;
    DROP TABLE IF EXISTS nominasi CASCADE;
    DROP TABLE IF EXISTS negara_mitra CASCADE;
    DROP TABLE IF EXISTS kategori CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
    DROP TABLE IF EXISTS roles CASCADE;
    DROP TABLE IF EXISTS _schema_migrations CASCADE;
  `);

  if (fs.existsSync(uploadDir)) {
    for (const entry of fs.readdirSync(uploadDir)) {
      fs.rmSync(path.join(uploadDir, entry), { recursive: true, force: true });
    }
  }
  fs.mkdirSync(uploadDir, { recursive: true });

  await runMigrations(db);
  await seedDatabase(db, uploadDir);
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  (async () => {
    const config = loadConfig();
    const db = await createDbAdapter(config);
    try {
      await resetDatabase(db, config.uploadDir);
      console.log(`[db:reset] driver=${db.driver} reset complete`);
    } finally {
      await db.close();
    }
  })().catch((err) => {
    console.error('[db:reset] Failed:', err);
    process.exit(1);
  });
}
