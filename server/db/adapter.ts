import fs from 'node:fs';
import path from 'node:path';
import { PGlite, type Transaction as PGliteTransaction } from '@electric-sql/pglite';
import pg, { type Pool as PgPool, type PoolClient } from 'pg';
import type { AppConfig } from '../config';

const { Pool } = pg;

export interface DbQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface DbAdapter extends DbExecutor {
  readonly driver: 'pg' | 'pglite';
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  healthCheck(): Promise<{ ok: boolean; driver: 'pg' | 'pglite' }>;
  close(): Promise<void>;
}

function wrapPgExecutor(executor: PgPool | PoolClient): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<DbQueryResult<T>> {
      const res = await executor.query(sql, params);
      return {
        rows: res.rows as T[],
        rowCount: res.rowCount ?? res.rows.length,
      };
    },
    async exec(sql: string): Promise<void> {
      await executor.query(sql);
    },
  };
}

function wrapPgliteExecutor(executor: PGlite | PGliteTransaction): DbExecutor {
  return {
    async query<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = [],
    ): Promise<DbQueryResult<T>> {
      const res = await executor.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows || res.rows.length,
      };
    },
    async exec(sql: string): Promise<void> {
      await executor.exec(sql);
    },
  };
}

function createPgAdapter(pool: PgPool): DbAdapter {
  const rootExecutor = wrapPgExecutor(pool);
  return {
    driver: 'pg',
    query: rootExecutor.query,
    exec: rootExecutor.exec,
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrapPgExecutor(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    async healthCheck() {
      try {
        await pool.query('SELECT 1');
        return { ok: true, driver: 'pg' };
      } catch {
        return { ok: false, driver: 'pg' };
      }
    },
    async close() {
      await pool.end();
    },
  };
}

function createPgliteAdapter(pglite: PGlite): DbAdapter {
  const rootExecutor = wrapPgliteExecutor(pglite);
  return {
    driver: 'pglite',
    query: rootExecutor.query,
    exec: rootExecutor.exec,
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return pglite.transaction(async (tx) => fn(wrapPgliteExecutor(tx)));
    },
    async healthCheck() {
      try {
        await pglite.query('SELECT 1');
        return { ok: true, driver: 'pglite' };
      } catch {
        return { ok: false, driver: 'pglite' };
      }
    },
    async close() {
      if (!pglite.closed) {
        await pglite.close();
      }
    },
  };
}

export async function createDbAdapter(config: AppConfig): Promise<DbAdapter> {
  if (config.dbDriver === 'pg' && !config.databaseUrl) {
    if (!config.dbFallbackPglite) {
      throw new Error(
        'DB_DRIVER is set to "pg" but DATABASE_URL is empty and DB_FALLBACK_PGLITE is disabled',
      );
    }
    console.warn(
      `[DB] DB_DRIVER is set to "pg" but DATABASE_URL is empty; falling back to PGlite at ${config.pgliteDataDir}`,
    );
  }

  if (config.dbDriver !== 'pglite' && config.databaseUrl) {
    const pool = new Pool({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: 3000,
    });
    pool.on('error', (err) => {
      console.error('[DB] Unexpected pg pool error:', err.message);
    });

    try {
      await pool.query('SELECT 1');
      return createPgAdapter(pool);
    } catch (err) {
      await pool.end().catch(() => undefined);
      if (!config.dbFallbackPglite) {
        throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        `[DB] PostgreSQL connection failed (${message}); falling back to PGlite at ${config.pgliteDataDir}`,
      );
    }
  }

  fs.mkdirSync(path.dirname(config.pgliteDataDir), { recursive: true });
  fs.mkdirSync(config.pgliteDataDir, { recursive: true });

  const pglite = new PGlite(config.pgliteDataDir);
  await pglite.waitReady;
  return createPgliteAdapter(pglite);
}
