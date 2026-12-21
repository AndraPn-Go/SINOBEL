import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from './app';
import { loadConfig } from './config';
import { createDbAdapter } from './db/adapter';
import { runMigrations } from './db/migrate';
import { ensureAlumniSeeded } from './db/seed';

export async function startServer(): Promise<void> {
  const config = loadConfig();
  const db = await createDbAdapter(config);
  const migrationVersion = await runMigrations(db);
  await ensureAlumniSeeded(db);
  const app = createApp(db, config);

  const server = app.listen(config.port, () => {
    console.log(
      `[SINOBEL] API listening on http://localhost:${config.port} (driver=${db.driver}, migration=${migrationVersion})`,
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[SINOBEL] Received ${signal}, shutting down...`);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await db.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  startServer().catch((err) => {
    console.error('[SINOBEL] Failed to start server:', err);
    process.exit(1);
  });
}
