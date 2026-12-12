import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig } from '../config';
import { createDbAdapter, type DbAdapter } from './adapter';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

export async function runMigrations(db: DbAdapter): Promise<string> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      version VARCHAR(80) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const appliedRes = await db.query<{ version: string }>(
    'SELECT version FROM _schema_migrations ORDER BY version ASC',
  );
  const applied = new Set(appliedRes.rows.map((r) => r.version));

  let latestVersion = appliedRes.rows.at(-1)?.version ?? 'none';

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (!applied.has(version)) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await db.transaction(async (tx) => {
        await tx.exec(sql);
        await tx.query(
          'INSERT INTO _schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
          [version],
        );
      });
    }
    latestVersion = version;
  }

  return latestVersion;
}

export async function getLatestMigrationVersion(db: DbAdapter): Promise<string | null> {
  try {
    const res = await db.query<{ version: string }>(
      'SELECT version FROM _schema_migrations ORDER BY version DESC LIMIT 1',
    );
    return res.rows[0]?.version ?? null;
  } catch {
    return null;
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  (async () => {
    const config = loadConfig();
    const db = await createDbAdapter(config);
    try {
      const version = await runMigrations(db);
      console.log(`[db:migrate] driver=${db.driver} migration=${version}`);
    } finally {
      await db.close();
    }
  })().catch((err) => {
    console.error('[db:migrate] Failed:', err);
    process.exit(1);
  });
}
