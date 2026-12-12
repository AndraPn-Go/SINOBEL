import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app';
import { loadConfig, type AppConfig } from '../../server/config';
import { createDbAdapter, type DbAdapter } from '../../server/db/adapter';
import { runMigrations } from '../../server/db/migrate';
import { seedDatabase } from '../../server/db/seed';
import { SCHOLARSHIP_CATEGORIES, STANDARD_AGENCIES } from '../../shared/constants';
import type { DashboardStatsDTO } from '../../shared/types';

const SEED_IDS = {
  terdaftar1: '44444444-4444-4444-8444-444444444401',
  terdaftar2: '44444444-4444-4444-8444-444444444402',
  kategoriMagister: '22222222-2222-4222-8222-222222222201',
  kategoriDoktoral: '22222222-2222-4222-8222-222222222202',
  negaraJpn: '33333333-3333-4333-8333-333333333301',
} as const;

function makePdfBuffer(label = 'Dashboard Test PDF'): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${label}\n%%EOF\n`,
    'ascii',
  );
}

describe('Black Box 03: Dashboard Analytics & KPI MOV (4 cases)', () => {
  let tempRoot: string;
  let uploadDir: string;
  let config: AppConfig;
  let db: DbAdapter;
  let app: Express;

  let adminAgent: ReturnType<typeof request.agent>;
  let verifAgent: ReturnType<typeof request.agent>;
  let pimpinanAgent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sinobel-bb03-test-'));
    const pgliteDataDir = path.join(tempRoot, 'pglite');
    uploadDir = path.join(tempRoot, 'uploads');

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

    adminAgent = request.agent(app);
    expect(
      (await adminAgent.post('/api/auth/login').send({ username: 'admin', password: 'AdminKtln!2026' }))
        .status,
    ).toBe(200);

    verifAgent = request.agent(app);
    expect(
      (
        await verifAgent
          .post('/api/auth/login')
          .send({ username: 'verifikator1', password: 'VerifKtln!2026' })
      ).status,
    ).toBe(200);

    pimpinanAgent = request.agent(app);
    expect(
      (
        await pimpinanAgent
          .post('/api/auth/login')
          .send({ username: 'pimpinan', password: 'PimpinanKtln!2026' })
      ).status,
    ).toBe(200);
  }, 30_000);

  afterAll(async () => {
    if (db) {
      await db.close();
    }
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('Case 1: Rejects unauthenticated GET /api/dashboard with 401 and allows ADMIN, VERIFIKATOR, and PIMPINAN', async () => {
    const unauthRes = await request(app).get('/api/dashboard');
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.body.error.code).toBe('UNAUTHORIZED');

    for (const agent of [adminAgent, verifAgent, pimpinanAgent]) {
      const res = await agent.get('/api/dashboard');
      expect(res.status).toBe(200);
      expect(res.headers['x-query-time-ms']).toBeDefined();
      const body = res.body as DashboardStatsDTO;
      expect(body.kpi).toBeDefined();
      expect(body.by_kategori).toHaveLength(6);
      expect(body.by_disposisi).toBeDefined();
      expect(body.top_negara.length).toBeLessThanOrEqual(5);
      expect(Array.isArray(body.recent_logs)).toBe(true);
    }
  });

  it('Case 2: Returns real-time KPI totals, real DUPLICATE_BLOCKED count from log_aktivitas, and excludes soft-deleted rows', async () => {
    const initialRes = await pimpinanAgent.get('/api/dashboard');
    expect(initialRes.status).toBe(200);
    const initial = initialRes.body as DashboardStatsDTO;

    // Seed has 12 nominations: 2 TERDAFTAR, 2 PERLU_REVISI, 2 TERVERIFIKASI,
    // 2 DISPOSISI_BARU, 2 DISPOSISI_DIPROSES, 1 DISAHKAN, 1 DITOLAK
    expect(initial.kpi).toEqual({
      total_nominasi: 12,
      terverifikasi: 2,
      perlu_revisi: 2,
      disahkan: 1,
      ditolak: 1,
      duplicate_blocked: 0,
    });

    // Trigger a real MOV-3 duplicate block (same nomor_surat + nip as seed #1)
    const dupRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-101/KTLN/SETNEG/2026')
      .field('tanggal_surat', '2026-03-10')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Tes Duplikat Dashboard')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Andi Wijaya Kusuma')
      .field('nip_peserta', '199001012020011001')
      .field('jabatan_peserta', 'Analis Kebijakan')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('dup-check'), 'dup.pdf');
    expect(dupRes.status).toBe(409);

    // Soft-delete seed #2 (TERDAFTAR) as Admin
    const delRes = await adminAgent
      .delete(`/api/nominasi/${SEED_IDS.terdaftar2}`)
      .send({ alasan: 'Dibatalkan untuk pengujian KPI dashboard' });
    expect(delRes.status).toBe(200);

    const afterRes = await adminAgent.get('/api/dashboard');
    expect(afterRes.status).toBe(200);
    const after = afterRes.body as DashboardStatsDTO;

    expect(after.kpi.total_nominasi).toBe(11);
    expect(after.kpi.duplicate_blocked).toBe(1);
    expect(after.kpi.terverifikasi).toBe(2);
    expect(after.kpi.perlu_revisi).toBe(2);
    expect(after.kpi.disahkan).toBe(1);
    expect(after.kpi.ditolak).toBe(1);
  });

  it('Case 3: Returns 6 pure scholarship categories (including zero-count), 3 disposition strip counts + BELUM, and top 5 partner countries', async () => {
    // Soft-delete the only Doktoral Bilateral nomination (#4) temporarily? Wait: #4 is PERLU_REVISI,
    // let's soft-delete #4 via Admin? No, #4 is PERLU_REVISI so Admin can soft-delete it to verify zero-count LEFT JOIN!
    const delDoktoral = await adminAgent
      .delete('/api/nominasi/44444444-4444-4444-8444-444444444404')
      .send({ alasan: 'Uji kategori nol nominasi aktif' });
    expect(delDoktoral.status).toBe(200);

    const res = await verifAgent.get('/api/dashboard');
    expect(res.status).toBe(200);
    const body = res.body as DashboardStatsDTO;

    // 6 pure scholarship categories (all active categories present even if total === 0)
    expect(body.by_kategori).toHaveLength(6);
    for (const item of body.by_kategori) {
      expect(SCHOLARSHIP_CATEGORIES).toContain(item.jenis_dokumen);
      expect(typeof item.kuota_tahunan).toBe('number');
      expect(typeof item.total).toBe('number');
    }
    const doktoral = body.by_kategori.find((k) => k.kategori_id === SEED_IDS.kategoriDoktoral);
    expect(doktoral).toBeDefined();
    expect(doktoral!.total).toBe(0);

    // Disposition counts: remaining 10 rows -> BELUM=5 (#1, #3, #5, #6, #12), BARU=2 (#7, #8), DIPROSES=1 (#9), SELESAI=2 (#10, #11)
    expect(body.by_disposisi).toEqual({
      BELUM: 5,
      BARU: 2,
      DIPROSES: 1,
      SELESAI: 2,
    });

    // Top 5 partner countries ordered descending
    expect(body.top_negara).toHaveLength(5);
    for (let i = 1; i < body.top_negara.length; i += 1) {
      expect(body.top_negara[i - 1].total).toBeGreaterThanOrEqual(body.top_negara[i].total);
    }
    const sumTop = body.top_negara.reduce((acc, item) => acc + item.total, 0);
    expect(sumTop).toBeGreaterThan(0);
  });

  it('Case 4: Returns recent audit logs without exposing raw 18-digit NIPs or secrets', async () => {
    const res = await pimpinanAgent.get('/api/dashboard');
    expect(res.status).toBe(200);
    const body = res.body as DashboardStatsDTO;

    expect(body.recent_logs.length).toBeGreaterThan(0);
    expect(body.recent_logs.length).toBeLessThanOrEqual(10);

    const actions = body.recent_logs.map((l) => l.action);
    expect(actions).toContain('DUPLICATE_BLOCKED');

    for (const log of body.recent_logs) {
      expect(log.correlation_id).toBeTruthy();
      expect(log.action).toBeTruthy();
      expect(log.summary).toBeTruthy();
      expect(log.created_at).toBeTruthy();
    }

    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/\b\d{18}\b/);
    expect(serialized).not.toContain('AdminKtln!2026');
    expect(serialized).not.toContain('password_hash');
  });
});
