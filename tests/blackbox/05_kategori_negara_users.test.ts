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
import { SCHOLARSHIP_CATEGORIES } from '../../shared/constants';

describe('Black Box 05: Kategori, Negara Mitra & Manajemen Pengguna Internal (9 cases)', () => {
  let tempRoot: string;
  let config: AppConfig;
  let db: DbAdapter;
  let app: Express;

  let adminAgent: ReturnType<typeof request.agent>;
  let verifAgent: ReturnType<typeof request.agent>;
  let pimpinanAgent: ReturnType<typeof request.agent>;

  let createdKategoriId = '';
  let createdNegaraId = '';

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sinobel-master-users-test-'));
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

    adminAgent = request.agent(app);
    const adminLogin = await adminAgent
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'AdminKtln!2026' });
    expect(adminLogin.status).toBe(200);

    verifAgent = request.agent(app);
    const verifLogin = await verifAgent
      .post('/api/auth/login')
      .send({ username: 'verifikator1', password: 'VerifKtln!2026' });
    expect(verifLogin.status).toBe(200);

    pimpinanAgent = request.agent(app);
    const pimpinanLogin = await pimpinanAgent
      .post('/api/auth/login')
      .send({ username: 'pimpinan', password: 'PimpinanKtln!2026' });
    expect(pimpinanLogin.status).toBe(200);
  }, 30_000);

  afterAll(async () => {
    if (db) {
      await db.close();
    }
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('Case 1 (Kategori): List all 6 pure scholarship categories readable by all 3 roles with jumlah_arsip', async () => {
    const unauth = await request(app).get('/api/kategori');
    expect(unauth.status).toBe(401);

    for (const agent of [adminAgent, verifAgent, pimpinanAgent]) {
      const res = await agent.get('/api/kategori');
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.items)).toBe(true);
      expect(res.body.items).toHaveLength(6);

      for (const item of res.body.items) {
        expect(SCHOLARSHIP_CATEGORIES).toContain(item.jenis_dokumen);
        expect(typeof item.jumlah_arsip).toBe('number');
        expect(item.jumlah_arsip).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('Case 2 (Kategori): ADMIN creates a new valid scholarship category and records audit log', async () => {
    const res = await adminAgent.post('/api/kategori').send({
      kode_kategori: 'KAT-MAG-KHUSUS',
      nama_program: 'Beasiswa Magister Kebijakan Publik Khusus',
      jenis_dokumen: 'Beasiswa Magister Bilateral',
      kuota_tahunan: 12,
      deskripsi: 'Skema beasiswa magister bilateral tambahan untuk tahun anggaran berjalan.',
      is_active: true,
    });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
    expect(res.body.kode_kategori).toBe('KAT-MAG-KHUSUS');
    expect(res.body.kuota_tahunan).toBe(12);
    expect(res.body.jumlah_arsip).toBe(0);
    expect(res.body.is_active).toBe(true);
    createdKategoriId = res.body.id;

    // Duplicate kode_kategori returns 409 CONFLICT
    const dupRes = await adminAgent.post('/api/kategori').send({
      kode_kategori: 'KAT-MAG-KHUSUS',
      nama_program: 'Duplikat Kode',
      jenis_dokumen: 'Beasiswa Magister Bilateral',
      kuota_tahunan: 5,
      deskripsi: 'Duplikat kode kategori.',
    });
    expect(dupRes.status).toBe(409);

    const auditRes = await db.query<{ action: string }>(
      `SELECT action FROM log_aktivitas WHERE entity_type = 'kategori' AND entity_id = $1`,
      [createdKategoriId],
    );
    expect(auditRes.rows.some((r) => r.action === 'KATEGORI_CREATED')).toBe(true);
  });

  it('Case 3 (Kategori): ADMIN updates kuota_tahunan and toggles is_active; activeOnly=true filters inactive', async () => {
    expect(createdKategoriId).toBeTruthy();

    const updateRes = await adminAgent.put(`/api/kategori/${createdKategoriId}`).send({
      kuota_tahunan: 18,
      is_active: false,
    });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.kuota_tahunan).toBe(18);
    expect(updateRes.body.is_active).toBe(false);

    const activeRes = await verifAgent.get('/api/kategori?activeOnly=true');
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.items.some((k: { id: string }) => k.id === createdKategoriId)).toBe(false);

    const allRes = await verifAgent.get('/api/kategori');
    expect(allRes.status).toBe(200);
    expect(allRes.body.items.some((k: { id: string }) => k.id === createdKategoriId)).toBe(true);
  });

  it('Case 4 (Kategori): Rejects non-scholarship jenis_dokumen (422) and rejects writes by VERIFIKATOR/PIMPINAN (403)', async () => {
    const invalidDocRes = await adminAgent.post('/api/kategori').send({
      kode_kategori: 'KAT-MOU-INVALID',
      nama_program: 'Naskah Kerja Sama MoU',
      jenis_dokumen: 'MoU',
      kuota_tahunan: 10,
      deskripsi: 'Kategori non-beasiswa yang harus ditolak.',
    });
    expect(invalidDocRes.status).toBe(422);
    expect(invalidDocRes.body.error.code).toBe('VALIDATION_ERROR');

    const negativeQuotaRes = await adminAgent.post('/api/kategori').send({
      kode_kategori: 'KAT-NEGATIF',
      nama_program: 'Beasiswa Kuota Negatif',
      jenis_dokumen: 'Beasiswa Multilateral',
      kuota_tahunan: -1,
      deskripsi: 'Kuota negatif tidak valid.',
    });
    expect(negativeQuotaRes.status).toBe(422);

    for (const nonAdminAgent of [verifAgent, pimpinanAgent]) {
      const postRes = await nonAdminAgent.post('/api/kategori').send({
        kode_kategori: 'KAT-FORBIDDEN',
        nama_program: 'Tidak Berhak',
        jenis_dokumen: 'Beasiswa Multilateral',
        kuota_tahunan: 5,
        deskripsi: 'Harus ditolak 403.',
      });
      expect(postRes.status).toBe(403);
      expect(postRes.body.error.code).toBe('FORBIDDEN');

      const putRes = await nonAdminAgent
        .put(`/api/kategori/${createdKategoriId}`)
        .send({ kuota_tahunan: 99 });
      expect(putRes.status).toBe(403);
    }
  });

  it('Case 5 (Negara Mitra): List & filter BILATERAL/MULTILATERAL readable by all 3 roles with jumlah_arsip', async () => {
    const unauth = await request(app).get('/api/negara-mitra');
    expect(unauth.status).toBe(401);

    for (const agent of [adminAgent, verifAgent, pimpinanAgent]) {
      const allRes = await agent.get('/api/negara-mitra');
      expect(allRes.status).toBe(200);
      expect(allRes.body.items.length).toBeGreaterThanOrEqual(8);
      for (const item of allRes.body.items) {
        expect(typeof item.jumlah_arsip).toBe('number');
      }
    }

    const bilRes = await verifAgent.get('/api/negara-mitra?skema=BILATERAL');
    expect(bilRes.status).toBe(200);
    expect(bilRes.body.items.length).toBeGreaterThan(0);
    expect(
      bilRes.body.items.every((c: { skema_kemitraan: string }) => c.skema_kemitraan === 'BILATERAL'),
    ).toBe(true);

    const mulRes = await pimpinanAgent.get('/api/negara-mitra?skema=MULTILATERAL');
    expect(mulRes.status).toBe(200);
    expect(mulRes.body.items.length).toBeGreaterThan(0);
    expect(
      mulRes.body.items.every(
        (c: { skema_kemitraan: string }) => c.skema_kemitraan === 'MULTILATERAL',
      ),
    ).toBe(true);
  });

  it('Case 6 (Negara Mitra): ADMIN creates a new partner country and records audit log', async () => {
    const res = await adminAgent.post('/api/negara-mitra').send({
      kode_negara: 'SGP',
      nama_negara: 'Singapura',
      lembaga_donor: 'Singapore Cooperation Programme (SCP)',
      skema_kemitraan: 'BILATERAL',
      kawasan_geografis: 'Asia Tenggara',
      fokus_sektor: 'Tata Kelola Digital & Kebijakan Perkotaan',
      is_active: true,
    });

    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
    expect(res.body.kode_negara).toBe('SGP');
    expect(res.body.skema_kemitraan).toBe('BILATERAL');
    expect(res.body.jumlah_arsip).toBe(0);
    createdNegaraId = res.body.id;

    const dupRes = await adminAgent.post('/api/negara-mitra').send({
      kode_negara: 'SGP',
      nama_negara: 'Singapura Duplikat',
      lembaga_donor: 'SCP',
      skema_kemitraan: 'BILATERAL',
      kawasan_geografis: 'Asia Tenggara',
      fokus_sektor: 'Umum',
    });
    expect(dupRes.status).toBe(409);

    const auditRes = await db.query<{ action: string }>(
      `SELECT action FROM log_aktivitas WHERE entity_type = 'negara_mitra' AND entity_id = $1`,
      [createdNegaraId],
    );
    expect(auditRes.rows.some((r) => r.action === 'NEGARA_MITRA_CREATED')).toBe(true);
  });

  it('Case 7 (Negara Mitra): ADMIN updates partner details & toggles is_active; rejects VERIFIKATOR/PIMPINAN (403)', async () => {
    expect(createdNegaraId).toBeTruthy();

    const updateRes = await adminAgent.put(`/api/negara-mitra/${createdNegaraId}`).send({
      lembaga_donor: 'Temasek Foundation & SCP',
      fokus_sektor: 'Smart Governance & Public Policy',
      is_active: false,
    });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.lembaga_donor).toBe('Temasek Foundation & SCP');
    expect(updateRes.body.is_active).toBe(false);

    const activeRes = await verifAgent.get('/api/negara-mitra?activeOnly=true');
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.items.some((c: { id: string }) => c.id === createdNegaraId)).toBe(false);

    for (const nonAdminAgent of [verifAgent, pimpinanAgent]) {
      const postRes = await nonAdminAgent.post('/api/negara-mitra').send({
        kode_negara: 'NLD',
        nama_negara: 'Belanda',
        lembaga_donor: 'Nuffic StuNed',
        skema_kemitraan: 'BILATERAL',
        kawasan_geografis: 'Eropa Barat',
        fokus_sektor: 'Manajemen Air',
      });
      expect(postRes.status).toBe(403);

      const putRes = await nonAdminAgent
        .put(`/api/negara-mitra/${createdNegaraId}`)
        .send({ is_active: true });
      expect(putRes.status).toBe(403);
    }
  });

  it('Case 8 (Users & PIC Options): GET /api/users/pic-options for PIMPINAN/ADMIN only; GET/POST /api/users restricted to ADMIN without leaking passwords or NIPs in logs', async () => {
    // VERIFIKATOR forbidden from /api/users/pic-options and /api/users
    const verifPicRes = await verifAgent.get('/api/users/pic-options');
    expect(verifPicRes.status).toBe(403);

    const verifUsersRes = await verifAgent.get('/api/users');
    expect(verifUsersRes.status).toBe(403);

    const pimpinanUsersRes = await pimpinanAgent.get('/api/users');
    expect(pimpinanUsersRes.status).toBe(403);

    // PIMPINAN and ADMIN can read /api/users/pic-options containing ONLY active VERIFIKATOR { id, full_name, jabatan }
    for (const allowedAgent of [pimpinanAgent, adminAgent]) {
      const picRes = await allowedAgent.get('/api/users/pic-options');
      expect(picRes.status).toBe(200);
      expect(Array.isArray(picRes.body.items)).toBe(true);
      expect(picRes.body.items.length).toBeGreaterThanOrEqual(2);
      for (const pic of picRes.body.items) {
        expect(Object.keys(pic).sort()).toEqual(['full_name', 'id', 'jabatan']);
        expect(pic.nip_petugas).toBeUndefined();
        expect(pic.password_hash).toBeUndefined();
      }
    }

    // ADMIN GET /api/users returns raw 18-digit nip_petugas + masked, never password_hash
    const listUsersRes = await adminAgent.get('/api/users');
    expect(listUsersRes.status).toBe(200);
    expect(listUsersRes.body.items.length).toBeGreaterThanOrEqual(4);
    for (const u of listUsersRes.body.items) {
      expect(u.nip_petugas).toMatch(/^[0-9]{18}$/);
      expect(u.nip_petugas_masked).toMatch(/^\*{14}[0-9]{4}$/);
      expect(u.password_hash).toBeUndefined();
    }

    // Invalid 18-digit NIP rejected with 422 without leaking raw NIP in details
    const badNip = '12345678901234567';
    const badUserRes = await adminAgent.post('/api/users').send({
      username: 'verif_invalid',
      password: 'ValidPass!2026',
      full_name: 'Invalid User',
      nip_petugas: badNip,
      jabatan: 'Staf',
      role: 'VERIFIKATOR',
    });
    expect(badUserRes.status).toBe(422);
    expect(JSON.stringify(badUserRes.body)).not.toContain(badNip);

    // ADMIN creates new VERIFIKATOR user
    const rawNip = '199505052022011099';
    const rawPass = 'VerifBaruSecret!2026';
    const createRes = await adminAgent.post('/api/users').send({
      username: 'verifikator3',
      password: rawPass,
      full_name: 'Nadia Kusuma',
      nip_petugas: rawNip,
      jabatan: 'Analis Beasiswa Ahli Pertama',
      role: 'VERIFIKATOR',
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.username).toBe('verifikator3');
    expect(createRes.body.role).toBe('VERIFIKATOR');
    expect(createRes.body.nip_petugas).toBe(rawNip);
    expect(createRes.body.nip_petugas_masked).toBe('**************1099');
    expect(createRes.body.password_hash).toBeUndefined();

    // New user appears in pic-options
    const picAfter = await pimpinanAgent.get('/api/users/pic-options');
    expect(picAfter.status).toBe(200);
    expect(picAfter.body.items.some((p: { id: string }) => p.id === createRes.body.id)).toBe(true);

    // Audit log does NOT contain raw password or raw 18-digit NIP
    const auditUserRes = await db.query<{ summary: string; details_json: Record<string, unknown> }>(
      `SELECT summary, details_json FROM log_aktivitas WHERE entity_type = 'users' AND entity_id = $1`,
      [createRes.body.id],
    );
    expect(auditUserRes.rows).toHaveLength(1);
    const serializedAudit = JSON.stringify(auditUserRes.rows[0]);
    expect(serializedAudit).not.toContain(rawPass);
    expect(serializedAudit).not.toContain(rawNip);
  });

  it('Case 9 (Users Admin Safeguards): Blocks self-deactivation, self-role-demotion (409 SELF_ACTION_FORBIDDEN) and last active ADMIN deactivation (409 LAST_ADMIN_PROTECTED)', async () => {
    const meRes = await adminAgent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    const adminId: string = meRes.body.id;

    // Non-admin cannot PUT/PATCH /api/users/:id
    const verifPatch = await verifAgent
      .patch(`/api/users/${adminId}`)
      .send({ full_name: 'Hijack' });
    expect(verifPatch.status).toBe(403);

    // Whitespace-only password is rejected with 422
    const wsCreateRes = await adminAgent.post('/api/users').send({
      username: 'ws_invalid',
      password: '        ',
      full_name: 'Whitespace Pass',
      nip_petugas: '198808082012011088',
      jabatan: 'Staf',
      role: 'VERIFIKATOR',
    });
    expect(wsCreateRes.status).toBe(422);

    // Create a second active ADMIN so self-action vs last-admin safeguards are both exercised cleanly
    const admin2Create = await adminAgent.post('/api/users').send({
      username: 'admin2',
      password: 'AdminTwo!2026',
      full_name: 'Admin Kedua',
      nip_petugas: '198505052010011055',
      jabatan: 'Administrator Cadangan',
      role: 'ADMIN',
    });
    expect(admin2Create.status).toBe(201);
    const admin2Id: string = admin2Create.body.id;

    // Self password update keeps caller's current session active while revoking other sessions
    const admin2SelfSession = request.agent(app);
    expect(
      (
        await admin2SelfSession
          .post('/api/auth/login')
          .send({ username: 'admin2', password: 'AdminTwo!2026' })
      ).status,
    ).toBe(200);
    const admin2OtherSession = request.agent(app);
    expect(
      (
        await admin2OtherSession
          .post('/api/auth/login')
          .send({ username: 'admin2', password: 'AdminTwo!2026' })
      ).status,
    ).toBe(200);

    const selfResetRes = await admin2SelfSession
      .patch(`/api/users/${admin2Id}`)
      .send({ password: 'AdminTwoReset!2026' });
    expect(selfResetRes.status).toBe(200);
    expect((await admin2SelfSession.get('/api/auth/me')).status).toBe(200);
    expect((await admin2OtherSession.get('/api/auth/me')).status).toBe(401);

    // Resetting another user's password revokes all active sessions for that user
    const verif3Session = request.agent(app);
    expect(
      (
        await verif3Session
          .post('/api/auth/login')
          .send({ username: 'verifikator3', password: 'VerifBaruSecret!2026' })
      ).status,
    ).toBe(200);
    expect((await verif3Session.get('/api/auth/me')).status).toBe(200);

    const usersList = await adminAgent.get('/api/users');
    const verif3User = usersList.body.items.find(
      (u: { username: string }) => u.username === 'verifikator3',
    );
    expect(verif3User).toBeTruthy();

    const otherResetRes = await adminAgent
      .patch(`/api/users/${verif3User.id}`)
      .send({ password: 'VerifBaruReset!2026' });
    expect(otherResetRes.status).toBe(200);
    expect((await verif3Session.get('/api/auth/me')).status).toBe(401);

    // Block self-deactivation even when another active ADMIN exists
    const selfDeactivate = await adminAgent
      .patch(`/api/users/${adminId}`)
      .send({ is_active: false });
    expect(selfDeactivate.status).toBe(409);
    expect(selfDeactivate.body.error.code).toBe('SELF_ACTION_FORBIDDEN');

    // Block self-role-demotion even when another active ADMIN exists
    const selfDemote = await adminAgent
      .put(`/api/users/${adminId}`)
      .send({ role: 'VERIFIKATOR' });
    expect(selfDemote.status).toBe(409);
    expect(selfDemote.body.error.code).toBe('SELF_ACTION_FORBIDDEN');

    // Deactivating the second ADMIN succeeds (admin becomes the last active ADMIN)
    const deactivateSecond = await adminAgent
      .patch(`/api/users/${admin2Id}`)
      .send({ is_active: false });
    expect(deactivateSecond.status).toBe(200);
    expect(deactivateSecond.body.is_active).toBe(false);

    // Attempting to deactivate or demote the last active ADMIN is blocked with 409 LAST_ADMIN_PROTECTED
    const lastAdminDeactivate = await adminAgent
      .patch(`/api/users/${adminId}`)
      .send({ is_active: false });
    expect(lastAdminDeactivate.status).toBe(409);
    expect(lastAdminDeactivate.body.error.code).toBe('LAST_ADMIN_PROTECTED');

    const lastAdminDemote = await adminAgent
      .put(`/api/users/${adminId}`)
      .send({ role: 'VERIFIKATOR' });
    expect(lastAdminDemote.status).toBe(409);
    expect(lastAdminDemote.body.error.code).toBe('LAST_ADMIN_PROTECTED');
  });
});
