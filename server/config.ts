import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { MAX_PDF_BYTES } from '../shared/constants';

export interface AppConfig {
  port: number;
  databaseUrl: string;
  dbDriver: 'auto' | 'pg' | 'pglite';
  dbFallbackPglite: boolean;
  pgliteDataDir: string;
  uploadDir: string;
  sessionSecret: string;
  maxPdfBytes: number;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  publicTrackRateLimitPerMinute: number;
}

const booleanStringSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (val === undefined) return true;
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === 'false' || normalized === '0' || normalized === 'no') {
      return false;
    }
    return true;
  });

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().optional().default(''),
  DB_DRIVER: z.enum(['auto', 'pg', 'pglite']).default('auto'),
  DB_FALLBACK_PGLITE: booleanStringSchema,
  PGLITE_DATA_DIR: z.string().min(1).default('./data/pglite'),
  UPLOAD_DIR: z.string().min(1).default('./data/uploads'),
  SESSION_SECRET: z
    .string()
    .min(8)
    .default('sinobel-local-dev-secret-ganti-di-lingkungan-produksi'),
});

let envLoaded = false;

function maybeLoadDotEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // Ignore malformed optional .env file during fallback
    }
  }
}

export function loadConfig(envOverride?: Record<string, string | undefined>): AppConfig {
  if (!envOverride) {
    maybeLoadDotEnv();
  }

  const rawEnv = envOverride ?? process.env;
  const parsed = envSchema.parse({
    PORT: rawEnv.PORT || undefined,
    DATABASE_URL: rawEnv.DATABASE_URL ?? '',
    DB_DRIVER: rawEnv.DB_DRIVER || undefined,
    DB_FALLBACK_PGLITE: rawEnv.DB_FALLBACK_PGLITE,
    PGLITE_DATA_DIR: rawEnv.PGLITE_DATA_DIR || undefined,
    UPLOAD_DIR: rawEnv.UPLOAD_DIR || undefined,
    SESSION_SECRET: rawEnv.SESSION_SECRET || undefined,
  });

  return {
    port: parsed.PORT,
    databaseUrl: parsed.DATABASE_URL.trim(),
    dbDriver: parsed.DB_DRIVER,
    dbFallbackPglite: parsed.DB_FALLBACK_PGLITE,
    pgliteDataDir: path.resolve(process.cwd(), parsed.PGLITE_DATA_DIR),
    uploadDir: path.resolve(process.cwd(), parsed.UPLOAD_DIR),
    sessionSecret: parsed.SESSION_SECRET,
    maxPdfBytes: MAX_PDF_BYTES,
    sessionIdleMinutes: 60,
    sessionAbsoluteHours: 8,
    publicTrackRateLimitPerMinute: 15,
  };
}
