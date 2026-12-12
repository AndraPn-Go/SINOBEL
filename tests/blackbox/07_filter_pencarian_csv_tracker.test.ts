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
import { sanitizeCsvCell } from '../../server/services/csvExport';
import { ENDORSEMENT_MODE_SIMULATION, STANDARD_AGENCIES } from '../../shared/constants';
import type { AgencySummaryItem, NominasiDTO, PublicTrackDTO } from '../../shared/types';

const SEED_IDS = {
  terdaftar1: '44444444-4444-4444-8444-444444444401',
  terdaftar2: '44444444-4444-4444-8444-444444444402',
  perluRevisi1: '44444444-4444-4444-8444-444444444403',
  disahkan1: '44444444-4444-4444-8444-444444444411',
  ditolak1: '44444444-4444-4444-8444-444444444412',
  kategoriMagister: '22222222-2222-4222-8222-222222222201',
  kategoriShortCourse: '22222222-2222-4222-8222-222222222204',
  negaraJpn: '33333333-3333-4333-8333-333333333301',
  negaraKor: '33333333-3333-4333-8333-333333333306',
} as const;

function makePdfBuffer(label = 'Tracker Test PDF'): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${label}\n%%EOF\n`,
    'ascii',
  );
}

describe('Black Box 07: MOV-2 Search Telemetry, Agency Summary, Safe CSV & Public 4-Stage Tracker (6 cases)', () => {
  let tempRoot: string;
  let uploadDir: string;
  let config: AppConfig;
  let db: DbAdapter;
  let app: Express;

  let adminAgent: ReturnType<typeof request.agent>;
  let verifAgent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sinobel-bb07-test-'));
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
  }, 30_000);

  afterAll(async () => {
    if (db) {
      await db.close();
    }
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('Case 1: MOV-2 multi-parameter search & filter returns X-Query-Time-Ms < 60000 ms and accurate paginated rows', async () => {
    const res = await verifAgent
      .get('/api/nominasi')
      .query({
        q: 'Andi Wijaya',
        instansi: STANDARD_AGENCIES[0],
        negara_mitra_id: SEED_IDS.negaraJpn,
        kategori_id: SEED_IDS.kategoriMagister,
        status_alur: 'TERDAFTAR',
        disposisi_status: 'BELUM',
        tahun_anggaran: 2026,
        page: 1,
        limit: 5,
      });

    expect(res.status).toBe(200);
    expect(res.headers['x-query-time-ms']).toBeDefined();
    const queryTimeMs = Number(res.headers['x-query-time-ms']);
    expect(Number.isFinite(queryTimeMs)).toBe(true);
    expect(queryTimeMs).toBeGreaterThanOrEqual(0);
    expect(queryTimeMs).toBeLessThan(60_000);

    expect(res.body.total).toBe(1);
    expect(res.body.page).toBe(1);
    expect(res.body.limit).toBe(5);
    expect(res.body.items).toHaveLength(1);
    const item = res.body.items[0] as NominasiDTO;
    expect(item.id).toBe(SEED_IDS.terdaftar1);
    expect(item.nip_peserta_masked).toBe('**************1001');
    expect(item.nip_peserta).toBeUndefined();

    // Standalone instansi filter alias (both seed #1 and #2 are TERDAFTAR; instansi narrows to 1)
    const instansiOnlyRes = await verifAgent
      .get('/api/nominasi')
      .query({ instansi: STANDARD_AGENCIES[0], status_alur: 'TERDAFTAR' });
    expect(instansiOnlyRes.status).toBe(200);
    expect(instansiOnlyRes.body.total).toBe(1);
    expect(instansiOnlyRes.body.items[0].id).toBe(SEED_IDS.terdaftar1);

    // Pagination check across unfiltered list
    const page2Res = await verifAgent.get('/api/nominasi').query({ page: 2, limit: 5 });
    expect(page2Res.status).toBe(200);
    expect(page2Res.headers['x-query-time-ms']).toBeDefined();
    expect(page2Res.body.total).toBe(12);
    expect(page2Res.body.items).toHaveLength(5);
  });

  it('Case 2: Agency grouping summary aggregates counts per agency before /:id and CSV export neutralizes formula injection', async () => {
    const unauthSummary = await request(app).get('/api/nominasi/agencies-summary');
    expect(unauthSummary.status).toBe(401);

    const summaryRes = await verifAgent.get('/api/nominasi/agencies-summary');
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.headers['x-query-time-ms']).toBeDefined();

    const items = summaryRes.body.items as AgencySummaryItem[];
    expect(items.length).toBeGreaterThanOrEqual(10);

    const setneg = items.find((i) => i.instansi_pengusul === STANDARD_AGENCIES[0]);
    expect(setneg).toEqual({
      instansi_pengusul: STANDARD_AGENCIES[0],
      total: 1,
      terdaftar: 1,
      perlu_revisi: 0,
      terverifikasi: 0,
      disposisi: 0,
      disahkan: 0,
      ditolak: 0,
    });

    const dki = items.find((i) => i.instansi_pengusul === STANDARD_AGENCIES[14]);
    expect(dki).toEqual({
      instansi_pengusul: STANDARD_AGENCIES[14],
      total: 1,
      terdaftar: 0,
      perlu_revisi: 0,
      terverifikasi: 0,
      disposisi: 0,
      disahkan: 1,
      ditolak: 0,
    });

    // Review Focus #3: Create a nomination with formula injection triggers (=, +, -, @)
    // and verify GET /api/nominasi/export-csv neutralizes them with UTF-8 BOM,
    // plus verify sanitizeCsvCell neutralizes \t, \r, and space-padded triggers.
    const createTriggerRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-999/INJ/2026')
      .field('tanggal_surat', '2026-03-11')
      .field('tahun_anggaran', '2026')
      .field('perihal', '=CMD("calc")')
      .field('instansi_pengusul', '+1+1')
      .field('nama_peserta', '@SUM(A1:A2)')
      .field('nip_peserta', '199505052021011099')
      .field('jabatan_peserta', '-2+3')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraKor)
      .attach('pdf', makePdfBuffer('csv-inj'), 'csv-inj.pdf');
    expect(createTriggerRes.status).toBe(201);
    const createdId = (createTriggerRes.body as NominasiDTO).id;

    const csvRes = await verifAgent
      .get('/api/nominasi/export-csv')
      .query({ q: 'B-999/INJ/2026' });
    expect(csvRes.status).toBe(200);
    expect(csvRes.text.startsWith('\uFEFF')).toBe(true);
    expect(csvRes.text).toContain("'=CMD");
    expect(csvRes.text).toContain("'+1+1");
    expect(csvRes.text).toContain("'@SUM(A1:A2)");
    expect(csvRes.text).toContain("'-2+3");
    expect(csvRes.text).toContain('**************1099');
    expect(csvRes.text).not.toContain('199505052021011099');

    expect(sanitizeCsvCell('\t=CMD("calc")')).toBe('"\'\t=CMD(""calc"")"');
    expect(sanitizeCsvCell('\r+1')).toBe('"\'\r+1"');
    expect(sanitizeCsvCell('  -HYPERLINK("x")')).toBe('"\'  -HYPERLINK(""x"")"');

    // Clean up test record via Admin soft-delete so later counts stay predictable
    expect(
      (await adminAgent.delete(`/api/nominasi/${createdId}`).send({ alasan: 'Cleanup CSV test' }))
        .status,
    ).toBe(200);
  });

  it('Case 3: Public tracker returns 4-stage projection, masked 14-digit NIP, scrubbed revision note & Stage 04 OFFLINE_SIMULATION without leaking internals', async () => {
    // 1) PERLU_REVISI record (#3: ND-308/KLN/2026, NIP ...2003), test case-insensitive & extra spaces normalization
    const revRes = await request(app)
      .post('/api/public/track')
      .send({ nomor_surat: '  nd-308/kln/2026  ', nip_last4: '2003' });

    expect(revRes.status).toBe(200);
    const revBody = revRes.body as PublicTrackDTO;
    expect(revBody.nomor_surat).toBe('ND-308/KLN/2026');
    expect(revBody.nip_peserta_masked).toBe('**************2003');
    expect(revBody.status_alur).toBe('PERLU_REVISI');
    expect(revBody.currentStage).toBe(2);
    expect(revBody.isTerminal).toBe(false);
    expect(revBody.stages).toHaveLength(4);
    expect(revBody.stages[0].status).toBe('completed');
    expect(revBody.stages[1].status).toBe('revision');
    expect(revBody.catatan_revisi_publik).toContain('sertifikat kemampuan bahasa');
    expect(revBody.pengesahan_mode).toBeNull();

    // Must never leak raw 18-digit NIP or catatan_verifikasi_internal
    const revRaw = JSON.stringify(revBody);
    expect(revRaw).not.toContain('199203032020032003');
    expect(revRaw).not.toContain('catatan_verifikasi_internal');
    expect(revRaw).not.toContain('IELTS kedaluwarsa');

    // 2) DISAHKAN record (#11: 1024/-082.74/2026, NIP ...2011)
    const endorsedRes = await request(app)
      .post('/api/public/track')
      .send({ nomor_surat: '1024/-082.74/2026', nip_last4: '2011' });

    expect(endorsedRes.status).toBe(200);
    const endorsedBody = endorsedRes.body as PublicTrackDTO;
    expect(endorsedBody.nip_peserta_masked).toBe('**************2011');
    expect(endorsedBody.status_alur).toBe('DISAHKAN');
    expect(endorsedBody.currentStage).toBe(4);
    expect(endorsedBody.isTerminal).toBe(true);
    expect(endorsedBody.stages.map((s) => s.status)).toEqual([
      'completed',
      'completed',
      'completed',
      'completed',
    ]);
    expect(endorsedBody.pengesahan_nomor).toBe('BSRE-SIM-2026-000001');
    expect(endorsedBody.pengesahan_digest_prefix).toMatch(/^[0-9a-f]{16}$/);
    expect(endorsedBody.pengesahan_mode).toBe(ENDORSEMENT_MODE_SIMULATION);
    expect(endorsedBody.pengesahan_label).toContain('Simulasi Pengesahan Elektronik Lokal');
    expect(endorsedBody.endorsed_at).toBeTruthy();

    const endorsedRaw = JSON.stringify(endorsedBody);
    expect(endorsedRaw).not.toContain('199211112018112011');
    expect(endorsedRaw).not.toContain('catatan_verifikasi_internal');
  });

  it('Case 4: Public tracker hides soft-deleted rows (404) and prioritizes active resubmission over earlier DITOLAK entry', async () => {
    // Part A: Soft-deleted row (#2: S-204/MK.01/2026, NIP ...1002) must return 404 Data tidak ditemukan
    const delRes = await adminAgent
      .delete(`/api/nominasi/${SEED_IDS.terdaftar2}`)
      .send({ alasan: 'Dibatalkan untuk uji tracker' });
    expect(delRes.status).toBe(200);

    const trackDeletedRes = await request(app)
      .post('/api/public/track')
      .send({ nomor_surat: 'S-204/MK.01/2026', nip_last4: '1002' });
    expect(trackDeletedRes.status).toBe(404);
    expect(trackDeletedRes.body.error.message).toBe('Data tidak ditemukan');

    // Part B (Review Focus #4): Seed #12 is DITOLAK ('893.3/1180-BKD/2026', NIP '199112122019121012', kategori shortCourse).
    // Resubmit same nomor_surat & nip_peserta with a different category (kategoriMagister) so MOV-3 allows it.
    const resubmitRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', '893.3/1180-BKD/2026')
      .field('tanggal_surat', '2026-03-12')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Pengajuan Ulang Magister Setelah Penolakan Short Course')
      .field('instansi_pengusul', STANDARD_AGENCIES[15])
      .field('nama_peserta', 'Lukas Hendrawan')
      .field('nip_peserta', '199112122019121012')
      .field('jabatan_peserta', 'Analis Pemerintahan Daerah')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('resubmit'), 'resubmit.pdf');
    expect(resubmitRes.status).toBe(201);

    // Even if the older DITOLAK row had a newer updated_at timestamp, the active row must win!
    await db.query('UPDATE nominasi SET updated_at = NOW() + INTERVAL \'1 hour\' WHERE id = $1', [
      SEED_IDS.ditolak1,
    ]);

    const trackResubmitted = await request(app)
      .post('/api/public/track')
      .send({ nomor_surat: '893.3/1180-BKD/2026', nip_last4: '1012' });

    expect(trackResubmitted.status).toBe(200);
    const dto = trackResubmitted.body as PublicTrackDTO;
    expect(dto.status_alur).toBe('TERDAFTAR');
    expect(dto.isTerminal).toBe(false);
    expect(dto.currentStage).toBe(1);
    expect(dto.alasan_terminal).toBeNull();
  });

  it('Case 5: Public tracker returns identical 404 Data tidak ditemukan for wrong nomor_surat vs wrong nip_last4', async () => {
    const wrongNomorRes = await request(app)
      .post('/api/public/track')
      .send({ nomor_surat: 'TIDAK-ADA/999/2026', nip_last4: '1001' });

    const wrongNipRes = await request(app)
      .post('/api/public/track')
      .send({ nomor_surat: 'B-101/KTLN/SETNEG/2026', nip_last4: '9999' });

    expect(wrongNomorRes.status).toBe(404);
    expect(wrongNipRes.status).toBe(404);
    expect(wrongNomorRes.body.error.code).toBe('NOT_FOUND');
    expect(wrongNipRes.body.error.code).toBe('NOT_FOUND');
    expect(wrongNomorRes.body.error.message).toBe('Data tidak ditemukan');
    expect(wrongNipRes.body.error.message).toBe('Data tidak ditemukan');
  });

  it('Case 6: Public tracker enforces 15 req/min/IP rate limit returning 429 RATE_LIMITED', async () => {
    // Use a dedicated app instance backed by the same DB so prior test cases do not skew the 15-request window
    const rateLimitedApp = createApp(db, config);

    for (let i = 1; i <= 15; i += 1) {
      const res = await request(rateLimitedApp)
        .post('/api/public/track')
        .send({ nomor_surat: 'B-101/KTLN/SETNEG/2026', nip_last4: '1001' });
      expect(res.status).toBe(200);
    }

    const blockedRes = await request(rateLimitedApp)
      .post('/api/public/track')
      .send({ nomor_surat: 'B-101/KTLN/SETNEG/2026', nip_last4: '1001' });

    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe('RATE_LIMITED');
    expect(blockedRes.headers['retry-after']).toBeDefined();
  });
});
