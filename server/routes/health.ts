import fs from 'node:fs';
import { Router } from 'express';
import type { AppConfig } from '../config';
import type { DbAdapter } from '../db/adapter';
import { getLatestMigrationVersion } from '../db/migrate';
import { asyncHandler } from '../middleware/security';

export function createHealthRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const dbHealth = await db.healthCheck();
      const migrationVersion = await getLatestMigrationVersion(db);

      let uploadDirWritable = false;
      try {
        fs.mkdirSync(config.uploadDir, { recursive: true });
        fs.accessSync(config.uploadDir, fs.constants.R_OK | fs.constants.W_OK);
        uploadDirWritable = true;
      } catch {
        uploadDirWritable = false;
      }

      const ok = dbHealth.ok && Boolean(migrationVersion) && uploadDirWritable;
      res.status(ok ? 200 : 503).json({
        ok,
        dbDriver: dbHealth.driver,
        migrationVersion,
        uploadDirWritable,
      });
    }),
  );

  return router;
}
