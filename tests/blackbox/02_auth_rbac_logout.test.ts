import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig, type AppConfig } from '../../server/config';
import { createDbAdapter, type DbAdapter } from '../../server/db/adapter';
import { runMigrations } from '../../server/db/migrate';
import { seedDatabase } from '../../server/db/seed';
import { createApp } from '../../server/app';
import type { Express } from 'express';

describe('Black Box 02: Auth Sessions, RBAC Middleware, Health & Audit Logs (7 cases)', () => {
  let tempRoot: string;
  let config: AppConfig;
  let db: DbAdapter;
  let app: Express;

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sinobel-auth-test-'));
    const pgliteDataDir = path.join(tempRoot, 'pglite');
    const uploadDir = path.join(tempRoot, 'uploads');

    config = loadConfig({
      DATABASE_URL: '',
      DB_DRIVER: 'pglite',
      DB_FALLBACK_PGLITE: 'true',
      PGLITE_DATA_DIR: pgliteDataDir,
      UPLOAD_DIR: uploadDir,
    });

    db = await createDbAdapter(config);
    await runMigrations(db);
    await seedDatabase(db, uploadDir);
    app = createApp(db, config);
  }, 30_000);

  afterAll(async () => {
    if (db) {
      await db.close();
    }
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('Case 1: Login sukses ADMIN sets HttpOnly; SameSite=Lax cookie and returns role ADMIN + nip_petugas_masked', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'AdminKtln!2026' });

    expect(res.status).toBe(200);
    expect(res.headers['x-correlation-id']).toBeTruthy();

    const setCookie = res.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    const cookieHeader = Array.isArray(setCookie) ? setCookie.join('; ') : String(setCookie);
    expect(cookieHeader).toContain('sinobel_session=');
    expect(cookieHeader).toMatch(/HttpOnly/i);
    expect(cookieHeader).toMatch(/SameSite=Lax/i);

    expect(res.body.username).toBe('admin');
    expect(res.body.role).toBe('ADMIN');
    expect(res.body.nip_petugas_masked).toBe('**************1001');
    expect(res.body.password_hash).toBeUndefined();
    expect(res.body.nip_petugas).toBeUndefined();

    // Also verify GET /api/health returns healthy status
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toEqual({
      ok: true,
      dbDriver: 'pglite',
      migrationVersion: '001_init',
      uploadDirWritable: true,
    });
  });

  it('Case 2: Login sukses VERIFIKATOR returns role VERIFIKATOR and masked NIP', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'verifikator1', password: 'VerifKtln!2026' });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe('verifikator1');
    expect(res.body.role).toBe('VERIFIKATOR');
    expect(res.body.nip_petugas_masked).toBe('**************2002');
  });

  it('Case 3: Login sukses PIMPINAN returns role PIMPINAN and masked NIP', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'pimpinan', password: 'PimpinanKtln!2026' });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe('pimpinan');
    expect(res.body.role).toBe('PIMPINAN');
    expect(res.body.nip_petugas_masked).toBe('**************1004');
  });

  it('Case 4: Login ditolak (sandi salah / username tidak dikenal) returns 401 error envelope and logs AUTH_FAILED without raw password', async () => {
    const wrongPassSecret = 'SandiSalahUnik999!';
    const wrongPassRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: wrongPassSecret });

    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.body.error).toBeDefined();
    expect(wrongPassRes.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPassRes.body.error.correlationId).toBeTruthy();

    const unknownUserSecret = 'RahasiaTidakDikenal888!';
    const unknownRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'tidak_ada_user', password: unknownUserSecret });

    expect(unknownRes.status).toBe(401);
    expect(unknownRes.body.error.code).toBe('INVALID_CREDENTIALS');

    const auditRes = await db.query<{
      action: string;
      summary: string;
      details_json: Record<string, unknown>;
    }>(`SELECT action, summary, details_json FROM log_aktivitas WHERE action = 'AUTH_FAILED' ORDER BY id DESC LIMIT 2`);

    expect(auditRes.rows).toHaveLength(2);
    const serialized = JSON.stringify(auditRes.rows);
    expect(serialized).not.toContain(wrongPassSecret);
    expect(serialized).not.toContain(unknownUserSecret);
  });

  it('Case 5: Akses route internal tanpa cookie -> 401; akses /api/audit-logs memakai cookie VERIFIKATOR -> 403; ADMIN/PIMPINAN -> 200', async () => {
    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);
    expect(unauthMe.body.error.code).toBe('UNAUTHORIZED');

    const unauthAudit = await request(app).get('/api/audit-logs');
    expect(unauthAudit.status).toBe(401);
    expect(unauthAudit.body.error.code).toBe('UNAUTHORIZED');

    const verifAgent = request.agent(app);
    const verifLogin = await verifAgent
      .post('/api/auth/login')
      .send({ username: 'verifikator1', password: 'VerifKtln!2026' });
    expect(verifLogin.status).toBe(200);

    const verifAudit = await verifAgent.get('/api/audit-logs');
    expect(verifAudit.status).toBe(403);
    expect(verifAudit.body.error.code).toBe('FORBIDDEN');

    const adminAgent = request.agent(app);
    await adminAgent.post('/api/auth/login').send({ username: 'admin', password: 'AdminKtln!2026' });
    const adminAudit = await adminAgent.get('/api/audit-logs?page=1&limit=10');
    expect(adminAudit.status).toBe(200);
    expect(Array.isArray(adminAudit.body.items)).toBe(true);
    expect(typeof adminAudit.body.total).toBe('number');
    expect(adminAudit.body.total).toBeGreaterThan(0);

    const pimpinanAgent = request.agent(app);
    await pimpinanAgent
      .post('/api/auth/login')
      .send({ username: 'pimpinan', password: 'PimpinanKtln!2026' });
    const pimpinanAudit = await pimpinanAgent.get('/api/audit-logs?page=1&limit=5');
    expect(pimpinanAudit.status).toBe(200);
    expect(Array.isArray(pimpinanAudit.body.items)).toBe(true);
  });

  it('Case 6: Logout (POST /api/auth/logout) sets revoked_at in user_sessions, clears cookie, and returns 200', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'verifikator2', password: 'VerifKtln!2026' });
    expect(loginRes.status).toBe(200);

    const cookies = loginRes.headers['set-cookie'];
    const rawCookie = Array.isArray(cookies) ? cookies[0] : String(cookies);
    const sessionPair = rawCookie.split(';')[0];

    const meBefore = await request(app).get('/api/auth/me').set('Cookie', sessionPair);
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.username).toBe('verifikator2');

    const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', sessionPair);
    expect(logoutRes.status).toBe(200);

    const clearedSetCookie = logoutRes.headers['set-cookie'];
    const clearedHeader = Array.isArray(clearedSetCookie)
      ? clearedSetCookie.join('; ')
      : String(clearedSetCookie);
    expect(clearedHeader).toContain('sinobel_session=;');

    const sessionRows = await db.query<{ revoked_at: string | null }>(
      `SELECT s.revoked_at
       FROM user_sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE u.username = 'verifikator2'
       ORDER BY s.created_at DESC
       LIMIT 1`,
    );
    expect(sessionRows.rows).toHaveLength(1);
    expect(sessionRows.rows[0].revoked_at).not.toBeNull();
  });

  it('Case 7: Replay cookie lama pasca logout pada GET /api/auth/me returns 401 (Review Focus #5)', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'AdminKtln!2026' });
    expect(loginRes.status).toBe(200);

    const cookies = loginRes.headers['set-cookie'];
    const rawCookie = Array.isArray(cookies) ? cookies[0] : String(cookies);
    const sessionPair = rawCookie.split(';')[0];

    const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', sessionPair);
    expect(logoutRes.status).toBe(200);

    // Replay the exact same cookie after logout
    const replayMe = await request(app).get('/api/auth/me').set('Cookie', sessionPair);
    expect(replayMe.status).toBe(401);
    expect(replayMe.body.error.code).toBe('UNAUTHORIZED');

    const replayAudit = await request(app).get('/api/audit-logs').set('Cookie', sessionPair);
    expect(replayAudit.status).toBe(401);
  });
});
