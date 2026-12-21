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
      migrationVersion: '005_alumni_notifikasi_peserta_workflow',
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

  it('Case 8: POST /api/auth/register & /login use email + password only for PESERTA, reject invalid/duplicate emails, and block PESERTA from all internal API routes', async () => {
    const invalidEmail = await request(app).post('/api/auth/register').send({
      email: 'bukan-email-valid',
      password: 'PesertaKtln!2026',
    });
    expect(invalidEmail.status).toBe(422);

    const pesertaAgent = request.agent(app);
    const registerRes = await pesertaAgent.post('/api/auth/register').send({
      email: 'Rani.Peserta@Kemenkeu.go.id',
      password: 'PesertaKtln!2026',
      role: 'ADMIN', // Attempted escalation must be ignored; always assigned PESERTA
    });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.email).toBe('rani.peserta@kemenkeu.go.id');
    expect(registerRes.body.role).toBe('PESERTA');
    expect(registerRes.body.nip_petugas_masked).toBe('-');

    const duplicateRes = await request(app).post('/api/auth/register').send({
      email: 'rani.peserta@kemenkeu.go.id',
      password: 'PesertaKtln!2026',
    });
    expect(duplicateRes.status).toBe(409);

    // Case-insensitive email login works cleanly
    const loginRes = await pesertaAgent.post('/api/auth/login').send({
      email: 'RANI.PESERTA@kemenkeu.go.id',
      password: 'PesertaKtln!2026',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.role).toBe('PESERTA');
    expect(loginRes.body.email).toBe('rani.peserta@kemenkeu.go.id');

    // Registered PESERTA must be blocked (403 FORBIDDEN) from every internal API endpoint
    for (const internalPath of [
      '/api/dashboard',
      '/api/nominasi',
      '/api/nominasi/export-csv',
      '/api/kategori',
      '/api/negara-mitra',
      '/api/users',
      '/api/audit-logs',
    ]) {
      const blockedRes = await pesertaAgent.get(internalPath);
      expect(blockedRes.status).toBe(403);
      expect(blockedRes.body.error.code).toBe('FORBIDDEN');
    }

    const meRes = await pesertaAgent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.role).toBe('PESERTA');
  });

  it('Case 9: PESERTA /api/peserta/profile, avatar upload/stream/delete with magic-byte checks, and password change enforce RBAC and validation', async () => {
    const pesertaAgent = request.agent(app);
    const regRes = await pesertaAgent.post('/api/auth/register').send({
      email: 'andi.profil@kemenkeu.go.id',
      password: 'PesertaProfil!2026',
    });
    expect(regRes.status).toBe(201);

    // Internal staff must NOT access /api/peserta/profile
    const verifAgent = request.agent(app);
    await verifAgent
      .post('/api/auth/login')
      .send({ username: 'verifikator1', password: 'VerifKtln!2026' });
    const verifBlocked = await verifAgent.get('/api/peserta/profile');
    expect(verifBlocked.status).toBe(403);

    // Validation check on WhatsApp format
    const badWa = await pesertaAgent.put('/api/peserta/profile').send({
      full_name: 'Andi Profil',
      nip_petugas: '199401012020011009',
      no_wa: '12345',
      instansi: 'Kementerian Keuangan',
    });
    expect(badWa.status).toBe(422);

    // Valid profile save
    const updateRes = await pesertaAgent.put('/api/peserta/profile').send({
      full_name: 'Andi Profil ASN',
      nip_petugas: '199401012020011009',
      no_wa: '+62 812-3456-7890',
      instansi: 'Kementerian Keuangan',
    });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.full_name).toBe('Andi Profil ASN');
    expect(updateRes.body.nip_petugas).toBe('199401012020011009');
    expect(updateRes.body.no_wa).toBe('6281234567890');
    expect(updateRes.body.instansi).toBe('Kementerian Keuangan');

    // Reject non-image spoofed payload
    const fakeAvatarRes = await pesertaAgent
      .post('/api/peserta/profile/avatar')
      .attach('avatar', Buffer.from('not-a-real-image'), 'fake.png');
    expect(fakeAvatarRes.status).toBe(422);
    expect(fakeAvatarRes.body.error.code).toBe('INVALID_AVATAR_FORMAT');

    // Accept valid PNG magic header
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const avatarRes = await pesertaAgent
      .post('/api/peserta/profile/avatar')
      .attach('avatar', pngBytes, 'foto.png');
    expect(avatarRes.status).toBe(200);
    expect(avatarRes.body.has_avatar).toBe(true);
    expect(avatarRes.body.avatar_url).toContain('/api/peserta/profile/avatar?v=');

    const streamRes = await pesertaAgent.get('/api/peserta/profile/avatar');
    expect(streamRes.status).toBe(200);
    expect(streamRes.headers['content-type']).toBe('image/png');
    expect(streamRes.headers['x-content-type-options']).toBe('nosniff');

    const deleteAvatarRes = await pesertaAgent.delete('/api/peserta/profile/avatar');
    expect(deleteAvatarRes.status).toBe(200);
    expect(deleteAvatarRes.body.has_avatar).toBe(false);
    expect(deleteAvatarRes.body.avatar_url).toBeNull();

    // Password change checks current password and persists new password
    const wrongPassRes = await pesertaAgent.put('/api/peserta/profile/password').send({
      current_password: 'WrongPassword123',
      new_password: 'PesertaBaru!2026',
    });
    expect(wrongPassRes.status).toBe(401);

    const passRes = await pesertaAgent.put('/api/peserta/profile/password').send({
      current_password: 'PesertaProfil!2026',
      new_password: 'PesertaBaru!2026',
    });
    expect(passRes.status).toBe(200);
    expect(passRes.body.ok).toBe(true);

    const reLoginRes = await request(app).post('/api/auth/login').send({
      email: 'andi.profil@kemenkeu.go.id',
      password: 'PesertaBaru!2026',
    });
    expect(reLoginRes.status).toBe(200);
  });

  it('Case 10: PESERTA 1-category/year lock persists after DITOLAK, triggers VERIFIKATOR & PESERTA notifications, and /api/alumni enforces RBAC with safe public projection', async () => {
    const pesertaAgent = request.agent(app);
    await pesertaAgent.post('/api/auth/register').send({
      email: 'budi.pengajuan@kemenkeu.go.id',
      password: 'PesertaAjukan!2026',
    });

    const catalogRes = await pesertaAgent.get('/api/peserta/catalog');
    expect(catalogRes.status).toBe(200);
    expect(catalogRes.body.categories.length).toBeGreaterThanOrEqual(2);
    const [catA, catB] = catalogRes.body.categories;
    const country = catalogRes.body.countries[0];

    const minimalPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    );
    const currentYear = new Date().getFullYear();

    // 1) First submission succeeds and saves dynamic fields
    const submit1 = await pesertaAgent
      .post('/api/peserta/pengajuan')
      .field('kategori_id', catA.id)
      .field('negara_mitra_id', country.id)
      .field('tahun_anggaran', String(currentYear))
      .field('nomor_surat', `B-901/PST/${currentYear}`)
      .field('tanggal_surat', `${currentYear}-02-01`)
      .field('perihal', 'Usulan Beasiswa Mandiri')
      .field('instansi_pengusul', 'Kementerian Keuangan')
      .field('nama_peserta', 'Budi Santoso ASN')
      .field('nip_peserta', '199305052019011077')
      .field('data_tambahan_json', JSON.stringify({ universitas_tujuan: 'University of Tokyo' }))
      .attach('pdf', minimalPdf, 'berkas_awal.pdf');
    expect(submit1.status).toBe(201);
    expect(submit1.body.data_tambahan_json.universitas_tujuan).toBe('University of Tokyo');
    const nominasiId = submit1.body.id as string;

    // 2) Second category in same tahun_anggaran is BLOCKED (409)
    const submit2 = await pesertaAgent
      .post('/api/peserta/pengajuan')
      .field('kategori_id', catB.id)
      .field('negara_mitra_id', country.id)
      .field('tahun_anggaran', String(currentYear))
      .field('nomor_surat', `B-902/PST/${currentYear}`)
      .field('tanggal_surat', `${currentYear}-02-02`)
      .field('perihal', 'Usulan Kategori Kedua')
      .field('instansi_pengusul', 'Kementerian Keuangan')
      .field('nama_peserta', 'Budi Santoso ASN')
      .field('nip_peserta', '199305052019011077')
      .attach('pdf', minimalPdf, 'berkas_kedua.pdf');
    expect(submit2.status).toBe(409);
    expect(submit2.body.error.code).toBe('PESERTA_CATEGORY_LOCKED');

    // 3) VERIFIKATOR receives notification and verifies the submission
    const verifAgent = request.agent(app);
    await verifAgent
      .post('/api/auth/login')
      .send({ username: 'verifikator1', password: 'VerifKtln!2026' });

    const verifNotif = await verifAgent.get('/api/notifikasi?limit=10');
    expect(verifNotif.status).toBe(200);
    expect(
      verifNotif.body.items.some((n: { title: string }) => /Pengajuan Baru dari Peserta/i.test(n.title)),
    ).toBe(true);

    const verifyRes = await verifAgent.patch(`/api/nominasi/${nominasiId}/verify`).send({
      row_version: 1,
      target_status: 'TERVERIFIKASI',
      checklist_syarat: {
        surat_pengantar_kl: true,
        sk_nip_asn: true,
        loa_undangan_donor: true,
        sertifikat_bahasa: true,
        surat_tugas_belajar: true,
      },
    });
    expect(verifyRes.status).toBe(200);

    // 4) PIMPINAN rejects (DITOLAK) -> PESERTA still locked for the same year!
    const pimpinanAgent = request.agent(app);
    await pimpinanAgent
      .post('/api/auth/login')
      .send({ username: 'pimpinan', password: 'PimpinanKtln!2026' });

    const rejectRes = await pimpinanAgent.patch(`/api/nominasi/${nominasiId}/dispose`).send({
      row_version: verifyRes.body.row_version,
      action: 'DITOLAK',
      alasan_terminal: 'Dokumen belum memenuhi kriteria prioritas tahun ini.',
    });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.status_alur).toBe('DITOLAK');

    const submitAfterReject = await pesertaAgent
      .post('/api/peserta/pengajuan')
      .field('kategori_id', catB.id)
      .field('negara_mitra_id', country.id)
      .field('tahun_anggaran', String(currentYear))
      .field('nomor_surat', `B-903/PST/${currentYear}`)
      .field('tanggal_surat', `${currentYear}-02-05`)
      .field('perihal', 'Coba Daftar Ulang Pasca Ditolak')
      .field('instansi_pengusul', 'Kementerian Keuangan')
      .field('nama_peserta', 'Budi Santoso ASN')
      .field('nip_peserta', '199305052019011077')
      .attach('pdf', minimalPdf, 'berkas_ulang.pdf');
    expect(submitAfterReject.status).toBe(409);
    expect(submitAfterReject.body.error.code).toBe('PESERTA_CATEGORY_LOCKED');

    // 5) PESERTA receives verification & rejection notifications
    const pesertaNotif = await pesertaAgent.get('/api/notifikasi?limit=20');
    expect(pesertaNotif.status).toBe(200);
    expect(
      pesertaNotif.body.items.some((n: { category: string }) => n.category === 'VERIFIKASI'),
    ).toBe(true);
    expect(
      pesertaNotif.body.items.some((n: { category: string }) => n.category === 'PENOLAKAN'),
    ).toBe(true);

    // 6) Alumni RBAC: VERIFIKATOR GET 200 / POST 403; ADMIN CRUD; public GET 200 with zero NIP
    const verifAlumniGet = await verifAgent.get('/api/alumni');
    expect(verifAlumniGet.status).toBe(200);
    expect(Array.isArray(verifAlumniGet.body.items)).toBe(true);

    const verifAlumniPost = await verifAgent.post('/api/alumni').send({
      nama_lengkap: 'Uji Verifikator',
      instansi: 'Kemensetneg',
      kampus_lembaga: 'University of Melbourne',
      tahun_lulus: 2025,
      ringkasan_capaian: 'Harus ditolak 403.',
    });
    expect(verifAlumniPost.status).toBe(403);

    const adminAgent = request.agent(app);
    await adminAgent
      .post('/api/auth/login')
      .send({ username: 'admin', password: 'AdminKtln!2026' });

    const createAlumni = await adminAgent.post('/api/alumni').send({
      nama_lengkap: 'Dr. Uji Alumni Demo',
      instansi: 'Kementerian Keuangan',
      kampus_lembaga: 'London School of Economics',
      tahun_lulus: 2025,
      ringkasan_capaian: 'Riset kebijakan fiskal hijau.',
      tampil_publik: true,
    });
    expect(createAlumni.status).toBe(201);
    const alumniId = createAlumni.body.id as string;

    const updateAlumni = await adminAgent.put(`/api/alumni/${alumniId}`).send({
      nama_lengkap: 'Dr. Uji Alumni Demo',
      instansi: 'Kementerian Keuangan',
      kampus_lembaga: 'London School of Economics',
      tahun_lulus: 2025,
      ringkasan_capaian: 'Riset kebijakan fiskal berkelanjutan.',
      tampil_publik: true,
    });
    expect(updateAlumni.status).toBe(200);

    const publicAlumni = await request(app).get('/api/public/alumni');
    expect(publicAlumni.status).toBe(200);
    expect(Array.isArray(publicAlumni.body.items)).toBe(true);
    for (const row of publicAlumni.body.items as Array<Record<string, unknown>>) {
      expect(row.nip_peserta).toBeUndefined();
      expect(row.nip_petugas).toBeUndefined();
    }

    const delAlumni = await adminAgent.delete(`/api/alumni/${alumniId}`);
    expect(delAlumni.status).toBe(200);
  });

  it('Case 11: PUT /api/peserta/pengajuan/:id/revisi resets status & notifies VERIFIKATOR, /api/nominasi/queue enforces RBAC, and /api/alumni returns unfiltered filterOptions', async () => {
    const pesertaAgent = request.agent(app);
    await pesertaAgent.post('/api/auth/register').send({
      email: 'dewi.revisi@kemenkeu.go.id',
      password: 'PesertaRevisi!2026',
    });

    const catalogRes = await pesertaAgent.get('/api/peserta/catalog');
    const cat = catalogRes.body.categories[0];
    const country = catalogRes.body.countries[0];
    const currentYear = new Date().getFullYear();
    const minimalPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    );

    const submitRes = await pesertaAgent
      .post('/api/peserta/pengajuan')
      .field('kategori_id', cat.id)
      .field('negara_mitra_id', country.id)
      .field('tahun_anggaran', String(currentYear))
      .field('nomor_surat', `B-950/REV/${currentYear}`)
      .field('tanggal_surat', `${currentYear}-03-01`)
      .field('perihal', 'Usulan Uji Revisi PDF')
      .field('instansi_pengusul', 'Kementerian Keuangan')
      .field('nama_peserta', 'Dewi Revisi ASN')
      .field('nip_peserta', '199202022018012088')
      .attach('pdf', minimalPdf, 'revisi_v1.pdf');
    expect(submitRes.status).toBe(201);
    const nomId = submitRes.body.id as string;

    // Cannot upload revision while still TERDAFTAR (409)
    const blockedRev = await pesertaAgent
      .put(`/api/peserta/pengajuan/${nomId}/revisi`)
      .attach('pdf', minimalPdf, 'revisi_premature.pdf');
    expect(blockedRev.status).toBe(409);

    // /api/nominasi/queue blocks PESERTA (403)
    const pesertaQueue = await pesertaAgent.get('/api/nominasi/queue');
    expect(pesertaQueue.status).toBe(403);

    // VERIFIKATOR sees item in /api/nominasi/queue and marks PERLU_REVISI
    const verifAgent = request.agent(app);
    await verifAgent
      .post('/api/auth/login')
      .send({ username: 'verifikator1', password: 'VerifKtln!2026' });

    const verifQueue = await verifAgent.get('/api/nominasi/queue');
    expect(verifQueue.status).toBe(200);
    expect(Array.isArray(verifQueue.body.items)).toBe(true);
    expect(verifQueue.body.items.length).toBeLessThanOrEqual(8);
    expect(verifQueue.body.items.some((r: { id: string }) => r.id === nomId)).toBe(true);

    const reqRev = await verifAgent.patch(`/api/nominasi/${nomId}/verify`).send({
      row_version: 1,
      target_status: 'PERLU_REVISI',
      catatan_revisi_publik: 'Mohon unggah ulang dokumen yang lebih terbaca.',
    });
    expect(reqRev.status).toBe(200);

    // PESERTA uploads revised PDF -> returns to TERDAFTAR, pdf_version increments to 2
    const revisedPdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\n%rev2\ntrailer<</Root 1 0 R>>\n%%EOF\n',
    );
    const revRes = await pesertaAgent
      .put(`/api/peserta/pengajuan/${nomId}/revisi`)
      .attach('pdf', revisedPdf, 'revisi_v2.pdf');
    expect(revRes.status).toBe(200);
    expect(revRes.body.status_alur).toBe('TERDAFTAR');
    expect(revRes.body.pdf_version).toBe(2);
    expect(revRes.body.catatan_revisi_publik).toBeNull();

    // VERIFIKATOR receives revision notification
    const verifNotif = await verifAgent.get('/api/notifikasi?limit=15');
    expect(
      verifNotif.body.items.some((n: { title: string }) => /Berkas Revisi Masuk/i.test(n.title)),
    ).toBe(true);

    // /api/alumni returns full filterOptions even when filtered by year
    const alumniFiltered = await verifAgent.get('/api/alumni?tahun_lulus=2024');
    expect(alumniFiltered.status).toBe(200);
    expect(alumniFiltered.body.filterOptions).toBeDefined();
    expect(alumniFiltered.body.filterOptions.years.length).toBeGreaterThanOrEqual(2);
    expect(alumniFiltered.body.filterOptions.instansi.length).toBeGreaterThanOrEqual(2);
  });
});
