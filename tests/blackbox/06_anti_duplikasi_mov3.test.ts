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
import { CHECKLIST_KEYS, STANDARD_AGENCIES } from '../../shared/constants';

const SEED_IDS = {
  terdaftar: '44444444-4444-4444-8444-444444444401',
  perluRevisi: '44444444-4444-4444-8444-444444444403',
  terverifikasi: '44444444-4444-4444-8444-444444444405',
  disahkan: '44444444-4444-4444-8444-444444444411',
  ditolak: '44444444-4444-4444-8444-444444444412',
  kategoriMagister: '22222222-2222-4222-8222-222222222201',
  kategoriShortCourse: '22222222-2222-4222-8222-222222222204',
  kategoriFellowship: '22222222-2222-4222-8222-222222222205',
  negaraJpn: '33333333-3333-4333-8333-333333333301',
  negaraKor: '33333333-3333-4333-8333-333333333306',
} as const;

function makePdfBuffer(label = 'SINOBEL Test PDF'): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${label}\n%%EOF\n`,
    'ascii',
  );
}

describe('Black Box 06: Nominasi CRUD, Safe PDF Storage & Anti-Duplikasi MOV-3 (8 cases)', () => {
  let tempRoot: string;
  let uploadDir: string;
  let config: AppConfig;
  let db: DbAdapter;
  let app: Express;

  let adminAgent: ReturnType<typeof request.agent>;
  let verifAgent: ReturnType<typeof request.agent>;
  let pimpinanAgent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sinobel-mov3-test-'));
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

  async function countDuplicateBlocked(): Promise<number> {
    const res = await db.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM log_aktivitas WHERE action = 'DUPLICATE_BLOCKED'`,
    );
    return Number(res.rows[0]?.cnt ?? 0);
  }

  function listUploadFiles(): string[] {
    return fs.readdirSync(uploadDir).sort();
  }

  it('Case 1: Blocks duplicate (normalized_nomor_surat, nip_peserta) with 409 DUPLICATE_SURAT_NIP, logs DUPLICATE_BLOCKED, and deletes orphan PDF', async () => {
    const filesBefore = listUploadFiles();
    const blockedBefore = await countDuplicateBlocked();

    // Seed #1 has nomor_surat 'B-101/KTLN/SETNEG/2026' and nip_peserta '199001012020011001'
    const res = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', '  b-101/ktln/setneg/2026  ')
      .field('tanggal_surat', '2026-03-10')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Duplikasi Surat dan NIP')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Andi Wijaya Kusuma')
      .field('nip_peserta', '199001012020011001')
      .field('jabatan_peserta', 'Analis Kebijakan Ahli Pertama')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('Case1-DupSuratNip'), 'dup-surat-nip.pdf');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_SURAT_NIP');
    expect(JSON.stringify(res.body)).not.toContain('199001012020011001');

    // Orphan cleanup: no stray PDF left in uploadDir
    expect(listUploadFiles()).toEqual(filesBefore);

    // DUPLICATE_BLOCKED persisted in log_aktivitas outside rolled-back tx, without raw 18-digit NIP
    const blockedAfter = await countDuplicateBlocked();
    expect(blockedAfter).toBe(blockedBefore + 1);

    const logRes = await db.query<{ summary: string; details_json: Record<string, unknown> }>(
      `SELECT summary, details_json FROM log_aktivitas WHERE action = 'DUPLICATE_BLOCKED' ORDER BY id DESC LIMIT 1`,
    );
    expect(logRes.rows).toHaveLength(1);
    expect(JSON.stringify(logRes.rows[0])).not.toContain('199001012020011001');
  });

  it('Case 2: Allows collective cover letter (same nomor_surat, different 18-digit nip_peserta) -> 201 and enforces UU PDP NIP visibility + PDF headers', async () => {
    const filesBefore = listUploadFiles();
    const collectiveNip = '199508172022031091';

    const createRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-101/KTLN/SETNEG/2026')
      .field('tanggal_surat', '2026-02-05')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Kolektif Surat Pengantar Sama Peserta Kedua')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Ratna Sari Dewi')
      .field('nip_peserta', collectiveNip)
      .field('jabatan_peserta', 'Perencana Ahli Pertama')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('Case2-Collective'), 'kolektif-ratna.pdf');

    expect(createRes.status).toBe(201);
    expect(createRes.body.id).toBeTruthy();
    expect(createRes.body.nomor_surat_norm).toBe('B-101/KTLN/SETNEG/2026');
    expect(createRes.body.nip_peserta_masked).toBe('**************1091');
    expect(createRes.body.status_alur).toBe('TERDAFTAR');
    expect(createRes.body.pdf_version).toBe(1);
    expect(createRes.body.row_version).toBe(1);

    const filesAfter = listUploadFiles();
    expect(filesAfter.length).toBe(filesBefore.length + 1);

    const createdId: string = createRes.body.id;

    // GET /api/nominasi list NEVER exposes raw nip_peserta for any role, and sets X-Query-Time-Ms
    for (const agent of [verifAgent, adminAgent, pimpinanAgent]) {
      const listRes = await agent.get('/api/nominasi?q=Ratna');
      expect(listRes.status).toBe(200);
      expect(listRes.headers['x-query-time-ms']).toBeTruthy();
      expect(listRes.body.items.length).toBeGreaterThanOrEqual(1);
      for (const item of listRes.body.items) {
        expect(item.nip_peserta_masked).toMatch(/^\*{14}[0-9]{4}$/);
        expect(item.nip_peserta).toBeUndefined();
      }
    }

    // GET /api/nominasi/:id exposes raw nip_peserta ONLY to VERIFIKATOR
    const verifDetail = await verifAgent.get(`/api/nominasi/${createdId}`);
    expect(verifDetail.status).toBe(200);
    expect(verifDetail.body.nip_peserta).toBe(collectiveNip);
    expect(verifDetail.body.nip_peserta_masked).toBe('**************1091');

    for (const nonVerifAgent of [adminAgent, pimpinanAgent]) {
      const detail = await nonVerifAgent.get(`/api/nominasi/${createdId}`);
      expect(detail.status).toBe(200);
      expect(detail.body.nip_peserta_masked).toBe('**************1091');
      expect(detail.body.nip_peserta).toBeUndefined();
    }

    // GET /api/nominasi/:id/pdf streams valid PDF with nosniff
    const pdfRes = await pimpinanAgent.get(`/api/nominasi/${createdId}/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.headers['content-disposition']).toContain('inline');
    expect(pdfRes.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(pdfRes.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('Case 3: Blocks active duplicate (nip_peserta, kategori_id, tahun_anggaran) with 409 DUPLICATE_NIP_PROGRAM_YEAR and deletes orphan PDF', async () => {
    const filesBefore = listUploadFiles();
    const blockedBefore = await countDuplicateBlocked();

    // Seed #1 has nip '199001012020011001', kategoriMagister, tahun_anggaran 2026
    const res = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-999/BARU/SETNEG/2026')
      .field('tanggal_surat', '2026-03-11')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Ganda Kategori & Tahun Sama Nomor Surat Berbeda')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Andi Wijaya Kusuma')
      .field('nip_peserta', '199001012020011001')
      .field('jabatan_peserta', 'Analis Kebijakan Ahli Pertama')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('Case3-DupNipKatTahun'), 'dup-nip-kat-tahun.pdf');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_NIP_PROGRAM_YEAR');
    expect(listUploadFiles()).toEqual(filesBefore);
    expect(await countDuplicateBlocked()).toBe(blockedBefore + 1);
  });

  it('Case 4: Allows re-submission of (nip_peserta, kategori_id, tahun_anggaran) after prior record is DITOLAK or DIBATALKAN (DELETE by Admin) -> 201', async () => {
    // 4a. Re-submission after DITOLAK (Seed #12: nip 199112122019121012, kategoriShortCourse, 2026)
    const resubmitDitolak = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', '893.3/2200-BKD/2026')
      .field('tanggal_surat', '2026-03-12')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Pengajuan Ulang Pasca Penolakan')
      .field('instansi_pengusul', STANDARD_AGENCIES[15])
      .field('nama_peserta', 'Lukas Hendrawan')
      .field('nip_peserta', '199112122019121012')
      .field('jabatan_peserta', 'Analis Pemerintahan Daerah')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraKor)
      .attach('pdf', makePdfBuffer('Case4a-ResubmitDitolak'), 'resubmit-ditolak.pdf');

    expect(resubmitDitolak.status).toBe(201);
    expect(resubmitDitolak.body.status_alur).toBe('TERDAFTAR');

    // 4b. Soft-delete by ADMIN (DIBATALKAN) frees the active MOV-3 slot
    const nipForCancel = '199401012021011077';
    const firstCreate = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-777/LAN/2026')
      .field('tanggal_surat', '2026-03-12')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Awal Sebelum Dibatalkan')
      .field('instansi_pengusul', STANDARD_AGENCIES[11])
      .field('nama_peserta', 'Teguh Prakoso')
      .field('nip_peserta', nipForCancel)
      .field('jabatan_peserta', 'Analis SDM')
      .field('kategori_id', SEED_IDS.kategoriFellowship)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('Case4b-Initial'), 'initial-cancel.pdf');

    expect(firstCreate.status).toBe(201);
    const firstId: string = firstCreate.body.id;

    const deleteRes = await adminAgent.delete(`/api/nominasi/${firstId}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.status_alur).toBe('DIBATALKAN');

    // Soft-deleted record is hidden from GET /:id and GET /:id/pdf
    expect((await adminAgent.get(`/api/nominasi/${firstId}`)).status).toBe(404);
    expect((await adminAgent.get(`/api/nominasi/${firstId}/pdf`)).status).toBe(404);

    // Re-submission with exact same (nomor_surat, nip, kategori, tahun) succeeds now!
    const resubmitCancelled = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-777/LAN/2026')
      .field('tanggal_surat', '2026-03-13')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Pengajuan Ulang Pasca Pembatalan Admin')
      .field('instansi_pengusul', STANDARD_AGENCIES[11])
      .field('nama_peserta', 'Teguh Prakoso')
      .field('nip_peserta', nipForCancel)
      .field('jabatan_peserta', 'Analis SDM')
      .field('kategori_id', SEED_IDS.kategoriFellowship)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('Case4b-ResubmitCancelled'), 'resubmit-cancelled.pdf');

    expect(resubmitCancelled.status).toBe(201);
  });

  it('Case 5: Allows in-place PUT /api/nominasi/:id on PERLU_REVISI (increments pdf_version, resets checklist_syarat to false, swaps old PDF after commit) without duplicate error', async () => {
    const beforeDetail = await verifAgent.get(`/api/nominasi/${SEED_IDS.perluRevisi}`);
    expect(beforeDetail.status).toBe(200);
    expect(beforeDetail.body.status_alur).toBe('PERLU_REVISI');
    expect(beforeDetail.body.pdf_version).toBe(1);
    expect(beforeDetail.body.row_version).toBe(1);

    // Seed #3 has pdf_storage_key 'seed-nominasi-03.pdf'
    const oldSeedFilePath = path.join(uploadDir, 'seed-nominasi-03.pdf');
    expect(fs.existsSync(oldSeedFilePath)).toBe(true);

    const filesBefore = listUploadFiles();

    const replacementPdf = makePdfBuffer('Case5-ReplacementRevisionV2');
    const putRes = await verifAgent
      .put(`/api/nominasi/${SEED_IDS.perluRevisi}`)
      .field('row_version', String(beforeDetail.body.row_version))
      .field('perihal', 'Nominasi Fellowship Diplomasi Multilateral Uni Eropa (Revisi Lengkap)')
      .attach('pdf', replacementPdf, 'revisi-citra-v2.pdf');

    expect(putRes.status).toBe(200);
    expect(putRes.body.id).toBe(SEED_IDS.perluRevisi);
    expect(putRes.body.pdf_version).toBe(2);
    expect(putRes.body.row_version).toBe(2);
    expect(putRes.body.pdf_original_name).toBe('revisi-citra-v2.pdf');

    for (const key of CHECKLIST_KEYS) {
      expect(putRes.body.checklist_syarat[key]).toBe(false);
    }

    // Old PDF was removed after commit, and total file count stayed identical (1 replaced by 1)
    expect(fs.existsSync(oldSeedFilePath)).toBe(false);
    expect(listUploadFiles().length).toBe(filesBefore.length);

    // Streaming PDF returns the new replacement content
    const pdfRes = await verifAgent.get(`/api/nominasi/${SEED_IDS.perluRevisi}/pdf`);
    expect(pdfRes.status).toBe(200);
    expect(Buffer.from(pdfRes.body).toString('ascii')).toContain('Case5-ReplacementRevisionV2');

    // Metadata-only PUT (no file uploaded) also succeeds on PERLU_REVISI / TERDAFTAR
    const metaOnlyPut = await verifAgent
      .put(`/api/nominasi/${SEED_IDS.perluRevisi}`)
      .send({
        row_version: putRes.body.row_version,
        jabatan_peserta: 'Diplomat Ahli Madya',
      });
    expect(metaOnlyPut.status).toBe(200);
    expect(metaOnlyPut.body.row_version).toBe(3);
    expect(metaOnlyPut.body.jabatan_peserta).toBe('Diplomat Ahli Madya');
  });

  it('Case 6: Blocks PUT /api/nominasi/:id on TERVERIFIKASI or DISAHKAN (409) and blocks stale row_version (409 VERSION_CONFLICT) with orphan PDF cleanup', async () => {
    // 6a. TERVERIFIKASI cannot be edited via PUT
    const verifDetail = await verifAgent.get(`/api/nominasi/${SEED_IDS.terverifikasi}`);
    expect(verifDetail.status).toBe(200);
    const putVerified = await verifAgent
      .put(`/api/nominasi/${SEED_IDS.terverifikasi}`)
      .send({
        row_version: verifDetail.body.row_version,
        perihal: 'Mencoba ubah status TERVERIFIKASI',
      });
    expect(putVerified.status).toBe(409);

    // 6b. DISAHKAN cannot be edited via PUT
    const disahkanDetail = await verifAgent.get(`/api/nominasi/${SEED_IDS.disahkan}`);
    expect(disahkanDetail.status).toBe(200);
    const putEndorsed = await verifAgent
      .put(`/api/nominasi/${SEED_IDS.disahkan}`)
      .send({
        row_version: disahkanDetail.body.row_version,
        perihal: 'Mencoba ubah status DISAHKAN',
      });
    expect(putEndorsed.status).toBe(409);

    // 6c. Stale row_version on TERDAFTAR returns 409 VERSION_CONFLICT and cleans up uploaded PDF
    const targetDetail = await verifAgent.get(`/api/nominasi/${SEED_IDS.terdaftar}`);
    expect(targetDetail.status).toBe(200);
    const currentVersion: number = targetDetail.body.row_version;

    // First valid update advances row_version
    const firstEdit = await verifAgent
      .put(`/api/nominasi/${SEED_IDS.terdaftar}`)
      .send({
        row_version: currentVersion,
        perihal: 'Pembaruan Pertama Valid',
      });
    expect(firstEdit.status).toBe(200);
    expect(firstEdit.body.row_version).toBe(currentVersion + 1);

    const filesBeforeStale = listUploadFiles();
    const staleEdit = await verifAgent
      .put(`/api/nominasi/${SEED_IDS.terdaftar}`)
      .field('row_version', String(currentVersion))
      .field('perihal', 'Pembaruan Basi')
      .attach('pdf', makePdfBuffer('Case6-StaleConflict'), 'stale-edit.pdf');

    expect(staleEdit.status).toBe(409);
    expect(staleEdit.body.error.code).toBe('VERSION_CONFLICT');
    expect(listUploadFiles()).toEqual(filesBeforeStale);
  });

  it('Case 7: Soft-duplicate handshake via POST /api/nominasi/check-duplicate and confirm_soft_duplicate=true override', async () => {
    // Seed #1: nama_peserta='Andi Wijaya Kusuma', instansi_pengusul=STANDARD_AGENCIES[0], tahun_anggaran=2026
    const differentNip = '199609092023011088';

    // 7a. Pre-check detects soft duplicate (case-insensitive & trimmed)
    const preCheckRes = await verifAgent.post('/api/nominasi/check-duplicate').send({
      nomor_surat: 'B-888/KTLN/SETNEG/2026',
      nip_peserta: differentNip,
      kategori_id: SEED_IDS.kategoriMagister,
      tahun_anggaran: 2026,
      nama_peserta: '  andi wijaya kusuma  ',
      instansi_pengusul: STANDARD_AGENCIES[0],
    });

    expect(preCheckRes.status).toBe(200);
    expect(preCheckRes.body.has_soft_duplicate).toBe(true);
    expect(preCheckRes.body.hard_conflict).toBeNull();
    expect(preCheckRes.body.matches.length).toBeGreaterThanOrEqual(1);
    expect(preCheckRes.body.matches[0].nip_peserta_masked).toBe('**************1001');
    expect(preCheckRes.body.matches[0].nip_peserta).toBeUndefined();

    // 7b. POST without confirm_soft_duplicate returns 409 SOFT_DUPLICATE_WARNING, does NOT increment DUPLICATE_BLOCKED, cleans up PDF
    const filesBeforeWarn = listUploadFiles();
    const blockedBeforeWarn = await countDuplicateBlocked();

    const warnRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-888/KTLN/SETNEG/2026')
      .field('tanggal_surat', '2026-03-14')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Peserta Nama Sama NIP Berbeda')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'andi wijaya kusuma')
      .field('nip_peserta', differentNip)
      .field('jabatan_peserta', 'Analis Kebijakan')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('Case7-SoftWarn'), 'soft-warn.pdf');

    expect(warnRes.status).toBe(409);
    expect(warnRes.body.error.code).toBe('SOFT_DUPLICATE_WARNING');
    expect(listUploadFiles()).toEqual(filesBeforeWarn);
    expect(await countDuplicateBlocked()).toBe(blockedBeforeWarn);

    // 7c. POST with confirm_soft_duplicate=true succeeds (201) and logs SOFT_DUPLICATE_OVERRIDDEN
    const confirmRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-888/KTLN/SETNEG/2026')
      .field('tanggal_surat', '2026-03-14')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Peserta Nama Sama NIP Berbeda (Terkonfirmasi)')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'andi wijaya kusuma')
      .field('nip_peserta', differentNip)
      .field('jabatan_peserta', 'Analis Kebijakan')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .field('confirm_soft_duplicate', 'true')
      .attach('pdf', makePdfBuffer('Case7-SoftConfirmed'), 'soft-confirmed.pdf');

    expect(confirmRes.status).toBe(201);

    const overrideAudit = await db.query<{ action: string }>(
      `SELECT action FROM log_aktivitas WHERE entity_id = $1 AND action = 'SOFT_DUPLICATE_OVERRIDDEN'`,
      [confirmRes.body.id],
    );
    expect(overrideAudit.rows).toHaveLength(1);
  });

  it('Case 8: Enforces RBAC (403 on POST/PUT by ADMIN/PIMPINAN, 403 on DELETE by non-ADMIN), 409 IMMUTABLE_RECORD on DELETE DISAHKAN, and safe PDF magic-bytes/size guards', async () => {
    const filesBefore = listUploadFiles();

    // 8a. ADMIN & PIMPINAN cannot POST /api/nominasi (and any uploaded PDF must be cleaned up)
    for (const nonVerifAgent of [adminAgent, pimpinanAgent]) {
      const postRes = await nonVerifAgent
        .post('/api/nominasi')
        .field('nomor_surat', 'B-403/TEST/2026')
        .field('tanggal_surat', '2026-03-15')
        .field('tahun_anggaran', '2026')
        .field('perihal', 'Ditolak RBAC')
        .field('instansi_pengusul', STANDARD_AGENCIES[0])
        .field('nama_peserta', 'Pengguna Terlarang')
        .field('nip_peserta', '199701012023011055')
        .field('jabatan_peserta', 'Analis')
        .field('kategori_id', SEED_IDS.kategoriMagister)
        .field('negara_mitra_id', SEED_IDS.negaraJpn)
        .attach('pdf', makePdfBuffer('Case8-Forbidden'), 'forbidden.pdf');

      expect(postRes.status).toBe(403);
      expect(postRes.body.error.code).toBe('FORBIDDEN');

      const putRes = await nonVerifAgent
        .put(`/api/nominasi/${SEED_IDS.terdaftar}`)
        .send({ row_version: 1, perihal: 'Ditolak RBAC' });
      expect(putRes.status).toBe(403);
    }

    // 8b. VERIFIKATOR & PIMPINAN cannot DELETE /api/nominasi/:id
    for (const nonAdminAgent of [verifAgent, pimpinanAgent]) {
      const delRes = await nonAdminAgent.delete(`/api/nominasi/${SEED_IDS.terdaftar}`);
      expect(delRes.status).toBe(403);
      expect(delRes.body.error.code).toBe('FORBIDDEN');
    }

    // 8c. ADMIN cannot DELETE DISAHKAN record -> 409 IMMUTABLE_RECORD
    const delDisahkan = await adminAgent.delete(`/api/nominasi/${SEED_IDS.disahkan}`);
    expect(delDisahkan.status).toBe(409);
    expect(delDisahkan.body.error.code).toBe('IMMUTABLE_RECORD');

    // 8d. Non-PDF magic bytes rejected with 422 INVALID_PDF_FILE without orphan file
    const badMagicRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-422/BADPDF/2026')
      .field('tanggal_surat', '2026-03-15')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Berkas Palsu')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Peserta Uji PDF')
      .field('nip_peserta', '199702022023011066')
      .field('jabatan_peserta', 'Analis')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', Buffer.from('MZ-NOT-A-PDF-EXECUTABLE', 'ascii'), 'malware.pdf');

    expect(badMagicRes.status).toBe(422);
    expect(badMagicRes.body.error.code).toBe('INVALID_PDF_FILE');

    // 8e. Oversized PDF (> 10 MB) rejected with 413 FILE_TOO_LARGE without orphan file
    const oversizedBuf = Buffer.concat([
      Buffer.from('%PDF-1.4\n', 'ascii'),
      Buffer.alloc(10 * 1024 * 1024 + 64, 0x20),
    ]);
    const bigPdfRes = await verifAgent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-413/BIGPDF/2026')
      .field('tanggal_surat', '2026-03-15')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Berkas Terlalu Besar')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Peserta Uji Besar')
      .field('nip_peserta', '199703032023011077')
      .field('jabatan_peserta', 'Analis')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', oversizedBuf, 'oversized.pdf');

    expect(bigPdfRes.status).toBe(413);
    expect(bigPdfRes.body.error.code).toBe('FILE_TOO_LARGE');

    expect(listUploadFiles()).toEqual(filesBefore);
  });
});
