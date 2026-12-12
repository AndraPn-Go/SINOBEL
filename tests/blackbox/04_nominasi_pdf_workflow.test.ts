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
import {
  CHECKLIST_KEYS,
  ENDORSEMENT_MODE_SIMULATION,
  STANDARD_AGENCIES,
} from '../../shared/constants';

const USER_IDS = {
  admin: '11111111-1111-4111-8111-111111111101',
  verifikator1: '11111111-1111-4111-8111-111111111102',
  verifikator2: '11111111-1111-4111-8111-111111111103',
  pimpinan: '11111111-1111-4111-8111-111111111104',
} as const;

const SEED_IDS = {
  terdaftar1: '44444444-4444-4444-8444-444444444401',
  terdaftar2: '44444444-4444-4444-8444-444444444402',
  terverifikasi1: '44444444-4444-4444-8444-444444444405',
  terverifikasi2: '44444444-4444-4444-8444-444444444406',
  disposisiBaru1: '44444444-4444-4444-8444-444444444407',
  disposisiDiproses1: '44444444-4444-4444-8444-444444444409',
  disposisiSelesai1: '44444444-4444-4444-8444-444444444410',
  kategoriMagister: '22222222-2222-4222-8222-222222222201',
  kategoriShortCourse: '22222222-2222-4222-8222-222222222204',
  kategoriFellowship: '22222222-2222-4222-8222-222222222205',
  negaraJpn: '33333333-3333-4333-8333-333333333301',
  negaraAus: '33333333-3333-4333-8333-333333333302',
} as const;

const ALL_TRUE_CHECKLIST = {
  surat_pengantar_kl: true,
  sk_nip_asn: true,
  loa_undangan_donor: true,
  sertifikat_bahasa: true,
  surat_tugas_belajar: true,
};

function makePdfBuffer(label = 'SINOBEL Workflow Test PDF'): Buffer {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${label}\n%%EOF\n`,
    'ascii',
  );
}

describe('Black Box 04: Nominasi PDF, 5-Item Verification, Disposition, Stage 04 Endorsement & Safe CSV (8 cases)', () => {
  let tempRoot: string;
  let uploadDir: string;
  let config: AppConfig;
  let db: DbAdapter;
  let app: Express;

  let adminAgent: ReturnType<typeof request.agent>;
  let verif1Agent: ReturnType<typeof request.agent>;
  let verif2Agent: ReturnType<typeof request.agent>;
  let pimpinanAgent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sinobel-bb04-test-'));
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

    verif1Agent = request.agent(app);
    expect(
      (
        await verif1Agent
          .post('/api/auth/login')
          .send({ username: 'verifikator1', password: 'VerifKtln!2026' })
      ).status,
    ).toBe(200);

    verif2Agent = request.agent(app);
    expect(
      (
        await verif2Agent
          .post('/api/auth/login')
          .send({ username: 'verifikator2', password: 'VerifKtln!2026' })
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

  function listUploadFiles(): string[] {
    return fs.readdirSync(uploadDir).sort();
  }

  it('Case 1: Valid metadata + PDF upload (VERIFIKATOR) & authenticated PDF stream (200, application/pdf, nosniff; 401 unauthenticated)', async () => {
    const nip = '199501012021011011';
    const createRes = await verif1Agent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-0401/KTLN/2026')
      .field('tanggal_surat', '2026-04-01')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Beasiswa Magister Case 1')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Nadia Kusuma')
      .field('nip_peserta', nip)
      .field('jabatan_peserta', 'Analis Kebijakan')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('BB04-Case1'), 'nadia-kusuma.pdf');

    expect(createRes.status).toBe(201);
    expect(createRes.body.status_alur).toBe('TERDAFTAR');
    expect(createRes.body.nip_peserta_masked).toBe('**************1011');
    const createdId: string = createRes.body.id;

    // Unauthenticated PDF stream returns 401
    const unauthPdf = await request(app).get(`/api/nominasi/${createdId}/pdf`);
    expect(unauthPdf.status).toBe(401);

    // Authenticated PDF stream returns 200 with application/pdf + nosniff
    const authPdf = await pimpinanAgent.get(`/api/nominasi/${createdId}/pdf`);
    expect(authPdf.status).toBe(200);
    expect(authPdf.headers['content-type']).toContain('application/pdf');
    expect(authPdf.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(authPdf.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // Non-ASCII / semicolon PDF filename must stream 200 without ERR_INVALID_CHAR and emit RFC 5987 Content-Disposition
    const unicodeFilename = 'Surat \u2013 Pengantar; Uji (1).pdf';
    const unicodeUpload = await verif1Agent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-0401U/KTLN/2026')
      .field('tanggal_surat', '2026-04-01')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'Usulan Beasiswa Magister Filename Unicode')
      .field('instansi_pengusul', STANDARD_AGENCIES[0])
      .field('nama_peserta', 'Nadia Unicode')
      .field('nip_peserta', '199501012021011091')
      .field('jabatan_peserta', 'Analis Kebijakan')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('BB04-Case1-Unicode'), unicodeFilename);

    expect(unicodeUpload.status).toBe(201);
    const unicodePdfRes = await pimpinanAgent.get(`/api/nominasi/${unicodeUpload.body.id}/pdf`);
    expect(unicodePdfRes.status).toBe(200);
    expect(unicodePdfRes.headers['content-disposition']).toContain(
      'filename="Surat _ Pengantar_ Uji (1).pdf"',
    );
    expect(unicodePdfRes.headers['content-disposition']).toContain(
      "filename*=UTF-8''Surat%20%E2%80%93%20Pengantar%3B%20Uji%20%281%29.pdf",
    );
  });

  it('Case 2: Rejects oversized PDF (> 10 MB -> 413) and fake .pdf without %PDF- magic bytes (422) with orphan cleanup', async () => {
    const filesBefore = listUploadFiles();

    const oversizedBuf = Buffer.concat([
      Buffer.from('%PDF-1.4\n', 'ascii'),
      Buffer.alloc(10 * 1024 * 1024 + 128, 0x20),
    ]);

    const oversizeRes = await verif1Agent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-0402A/KTLN/2026')
      .field('tanggal_surat', '2026-04-02')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'PDF Terlalu Besar')
      .field('instansi_pengusul', STANDARD_AGENCIES[1])
      .field('nama_peserta', 'Peserta Oversize')
      .field('nip_peserta', '199502022021011022')
      .field('jabatan_peserta', 'Analis')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraAus)
      .attach('pdf', oversizedBuf, 'oversize.pdf');

    expect(oversizeRes.status).toBe(413);
    expect(oversizeRes.body.error.code).toBe('FILE_TOO_LARGE');

    const fakePdfRes = await verif1Agent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-0402B/KTLN/2026')
      .field('tanggal_surat', '2026-04-02')
      .field('tahun_anggaran', '2026')
      .field('perihal', 'PDF Palsu')
      .field('instansi_pengusul', STANDARD_AGENCIES[1])
      .field('nama_peserta', 'Peserta Fake PDF')
      .field('nip_peserta', '199502032021011023')
      .field('jabatan_peserta', 'Analis')
      .field('kategori_id', SEED_IDS.kategoriShortCourse)
      .field('negara_mitra_id', SEED_IDS.negaraAus)
      .attach('pdf', Buffer.from('NOT-A-REAL-PDF-PAYLOAD', 'ascii'), 'fake.pdf');

    expect(fakePdfRes.status).toBe(422);
    expect(fakePdfRes.body.error.code).toBe('INVALID_PDF_FILE');
    expect(listUploadFiles()).toEqual(filesBefore);
  });

  it('Case 3: Verifikasi Tab 2 (PATCH /:id/verify): PERLU_REVISI requires catatan_revisi_publik; TERVERIFIKASI requires all 5 checklist keys true; 403 for ADMIN & PIMPINAN', async () => {
    const targetRes = await verif1Agent.get(`/api/nominasi/${SEED_IDS.terdaftar1}`);
    expect(targetRes.status).toBe(200);
    const initialRowVersion: number = targetRes.body.row_version;

    // 3a. ADMIN & PIMPINAN blocked with 403
    for (const forbiddenAgent of [adminAgent, pimpinanAgent]) {
      const r = await forbiddenAgent.patch(`/api/nominasi/${SEED_IDS.terdaftar1}/verify`).send({
        row_version: initialRowVersion,
        target_status: 'PERLU_REVISI',
        catatan_revisi_publik: 'Tidak boleh akses',
      });
      expect(r.status).toBe(403);
      expect(r.body.error.code).toBe('FORBIDDEN');
    }

    // 3b. PERLU_REVISI rejects empty/whitespace catatan_revisi_publik (422)
    const emptyRevisionNote = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terdaftar1}/verify`)
      .send({
        row_version: initialRowVersion,
        target_status: 'PERLU_REVISI',
        catatan_revisi_publik: '   ',
        checklist_syarat: { surat_pengantar_kl: true },
      });
    expect(emptyRevisionNote.status).toBe(422);

    // 3c. TERVERIFIKASI rejects unless all 5 checklist keys are true (422)
    const incompleteVerify = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terdaftar1}/verify`)
      .send({
        row_version: initialRowVersion,
        target_status: 'TERVERIFIKASI',
        checklist_syarat: {
          ...ALL_TRUE_CHECKLIST,
          sertifikat_bahasa: false,
        },
      });
    expect(incompleteVerify.status).toBe(422);
    expect(incompleteVerify.body.error.code).toBe('CHECKLIST_INCOMPLETE');

    // 3d. Valid PERLU_REVISI updates partial checklist & catatan_revisi_publik, logs NOMINASI_REVISION_REQUESTED
    const revRes = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terdaftar1}/verify`)
      .send({
        row_version: initialRowVersion,
        target_status: 'PERLU_REVISI',
        checklist_syarat: {
          surat_pengantar_kl: true,
          sk_nip_asn: true,
          loa_undangan_donor: true,
          sertifikat_bahasa: false,
          surat_tugas_belajar: true,
        },
        catatan_revisi_publik: 'Mohon lampirkan sertifikat TOEFL/IELTS terbaru.',
        catatan_verifikasi_internal: 'Skor bahasa belum terlampir.',
      });
    expect(revRes.status).toBe(200);
    expect(revRes.body.status_alur).toBe('PERLU_REVISI');
    expect(revRes.body.row_version).toBe(initialRowVersion + 1);
    expect(revRes.body.catatan_revisi_publik).toBe('Mohon lampirkan sertifikat TOEFL/IELTS terbaru.');
    expect(revRes.body.checklist_syarat.sertifikat_bahasa).toBe(false);
    expect(revRes.body.checklist_syarat.surat_pengantar_kl).toBe(true);

    // 3e. Valid TERVERIFIKASI with partial merge completing remaining key (sertifikat_bahasa: true)
    const verifyRes = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terdaftar1}/verify`)
      .send({
        row_version: revRes.body.row_version,
        target_status: 'TERVERIFIKASI',
        checklist_syarat: { sertifikat_bahasa: true },
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.status_alur).toBe('TERVERIFIKASI');
    expect(verifyRes.body.row_version).toBe(revRes.body.row_version + 1);
    expect(verifyRes.body.verifikator_id).toBe(USER_IDS.verifikator1);
    expect(verifyRes.body.verified_at).toBeTruthy();
    expect(verifyRes.body.catatan_revisi_publik).toBeNull();
    for (const key of CHECKLIST_KEYS) {
      expect(verifyRes.body.checklist_syarat[key]).toBe(true);
    }

    const auditLogs = await db.query<{ action: string }>(
      `SELECT action FROM log_aktivitas WHERE entity_id = $1 AND action IN ('NOMINASI_REVISION_REQUESTED', 'NOMINASI_VERIFIED') ORDER BY id ASC`,
      [SEED_IDS.terdaftar1],
    );
    expect(auditLogs.rows.map((r) => r.action)).toEqual([
      'NOMINASI_REVISION_REQUESTED',
      'NOMINASI_VERIFIED',
    ]);
  });

  it('Case 4: Disposisi Tab 3 (PATCH /:id/dispose): PIMPINAN assigns active VERIFIKATOR PIC -> DISPOSISI_BARU; non-assigned VERIFIKATOR gets 403; assigned PIC moves BARU -> DIPROSES -> SELESAI', async () => {
    const detail = await pimpinanAgent.get(`/api/nominasi/${SEED_IDS.terverifikasi1}`);
    expect(detail.status).toBe(200);
    let rv: number = detail.body.row_version;

    // 4a. ADMIN cannot access /dispose (403)
    const adminForbidden = await adminAgent.patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`).send({
      row_version: rv,
      action: 'ASSIGN_PIC',
      pic_user_id: USER_IDS.verifikator1,
      instruksi_disposisi: 'Dilarang untuk admin',
    });
    expect(adminForbidden.status).toBe(403);

    // 4b. VERIFIKATOR cannot assign PIC (403)
    const verifAssignForbidden = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`)
      .send({
        row_version: rv,
        action: 'ASSIGN_PIC',
        pic_user_id: USER_IDS.verifikator1,
        instruksi_disposisi: 'Dilarang untuk verifikator',
      });
    expect(verifAssignForbidden.status).toBe(403);

    // 4c. PIMPINAN assigning non-VERIFIKATOR user (e.g. ADMIN) rejected with 422
    const invalidPicRes = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`)
      .send({
        row_version: rv,
        action: 'ASSIGN_PIC',
        pic_user_id: USER_IDS.admin,
        instruksi_disposisi: 'Coba tunjuk admin sebagai PIC',
      });
    expect(invalidPicRes.status).toBe(422);

    // 4d. PIMPINAN assigns verifikator1 as PIC -> DISPOSISI_BARU
    const assignRes = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`)
      .send({
        row_version: rv,
        action: 'ASSIGN_PIC',
        pic_user_id: USER_IDS.verifikator1,
        instruksi_disposisi: 'Proses telaah dan siapkan surat pengesahan.',
      });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.status_alur).toBe('DISPOSISI_BARU');
    expect(assignRes.body.disposisi_status).toBe('BARU');
    expect(assignRes.body.pic_user_id).toBe(USER_IDS.verifikator1);
    expect(assignRes.body.instruksi_disposisi).toBe('Proses telaah dan siapkan surat pengesahan.');
    expect(assignRes.body.disposed_at).toBeTruthy();
    rv = assignRes.body.row_version;

    // 4e. Non-assigned VERIFIKATOR (verifikator2) gets 403
    const nonPicRes = await verif2Agent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`)
      .send({
        row_version: rv,
        disposisi_status: 'DIPROSES',
      });
    expect(nonPicRes.status).toBe(403);
    expect(nonPicRes.body.error.code).toBe('FORBIDDEN');

    // 4f. Assigned PIC (verifikator1) moves BARU -> DIPROSES -> SELESAI
    const toDiproses = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`)
      .send({
        row_version: rv,
        disposisi_status: 'DIPROSES',
      });
    expect(toDiproses.status).toBe(200);
    expect(toDiproses.body.status_alur).toBe('DISPOSISI_DIPROSES');
    expect(toDiproses.body.disposisi_status).toBe('DIPROSES');
    rv = toDiproses.body.row_version;

    const toSelesai = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi1}/dispose`)
      .send({
        row_version: rv,
        disposisi_status: 'SELESAI',
      });
    expect(toSelesai.status).toBe(200);
    expect(toSelesai.body.status_alur).toBe('DISPOSISI_DIPROSES');
    expect(toSelesai.body.disposisi_status).toBe('SELESAI');
    expect(toSelesai.body.row_version).toBe(rv + 1);
  });

  it('Case 5: PIMPINAN executes RETURN_TO_REVISION from DISPOSISI_DIPROSES (resets disposition, keeps checklist) and DITOLAK (saves alasan_terminal + terminal_from_status)', async () => {
    // 5a. RETURN_TO_REVISION on Seed #9 (DISPOSISI_DIPROSES)
    const diprosesDetail = await pimpinanAgent.get(`/api/nominasi/${SEED_IDS.disposisiDiproses1}`);
    expect(diprosesDetail.status).toBe(200);
    const diprosesRv: number = diprosesDetail.body.row_version;

    // Assigned VERIFIKATOR cannot execute RETURN_TO_REVISION or DITOLAK (403)
    const verifReturnForbidden = await verif1Agent
      .patch(`/api/nominasi/${SEED_IDS.disposisiDiproses1}/dispose`)
      .send({
        row_version: diprosesRv,
        action: 'RETURN_TO_REVISION',
        catatan_revisi_publik: 'Verifikator tidak berhak',
      });
    expect(verifReturnForbidden.status).toBe(403);

    // Empty catatan_revisi_publik rejected with 422
    const emptyReturn = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.disposisiDiproses1}/dispose`)
      .send({
        row_version: diprosesRv,
        action: 'RETURN_TO_REVISION',
        catatan_revisi_publik: '',
      });
    expect(emptyReturn.status).toBe(422);

    // Valid RETURN_TO_REVISION
    const returnRes = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.disposisiDiproses1}/dispose`)
      .send({
        row_version: diprosesRv,
        action: 'RETURN_TO_REVISION',
        catatan_revisi_publik: 'Perbaiki format surat tugas belajar sesuai arahan Pimpinan.',
      });
    expect(returnRes.status).toBe(200);
    expect(returnRes.body.status_alur).toBe('PERLU_REVISI');
    expect(returnRes.body.disposisi_status).toBe('BELUM');
    expect(returnRes.body.pic_user_id).toBeNull();
    expect(returnRes.body.instruksi_disposisi).toBeNull();
    expect(returnRes.body.disposed_at).toBeNull();
    expect(returnRes.body.catatan_revisi_publik).toBe(
      'Perbaiki format surat tugas belajar sesuai arahan Pimpinan.',
    );
    // Preserves checklist_syarat
    for (const key of CHECKLIST_KEYS) {
      expect(returnRes.body.checklist_syarat[key]).toBe(true);
    }

    // 5b. DITOLAK on Seed #7 (DISPOSISI_BARU)
    const baruDetail = await pimpinanAgent.get(`/api/nominasi/${SEED_IDS.disposisiBaru1}`);
    expect(baruDetail.status).toBe(200);
    const baruRv: number = baruDetail.body.row_version;

    // Empty alasan_terminal rejected (422)
    const emptyReject = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.disposisiBaru1}/dispose`)
      .send({
        row_version: baruRv,
        action: 'DITOLAK',
        alasan_terminal: '   ',
      });
    expect(emptyReject.status).toBe(422);

    const rejectRes = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.disposisiBaru1}/dispose`)
      .send({
        row_version: baruRv,
        action: 'DITOLAK',
        alasan_terminal: 'Program beasiswa ditunda oleh lembaga donor pada tahun berjalan.',
      });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.status_alur).toBe('DITOLAK');
    expect(rejectRes.body.alasan_terminal).toBe(
      'Program beasiswa ditunda oleh lembaga donor pada tahun berjalan.',
    );
    expect(rejectRes.body.terminal_from_status).toBe('DISPOSISI_BARU');
  });

  it('Case 6: Stage 04 POST /:id/endorse requires PIMPINAN, disposisi_status === SELESAI, and valid password (401 on wrong password); persists BSRE-SIM-YYYY-XXXXXX, 64-char SHA-256, OFFLINE_SIMULATION & immutable log_aktivitas', async () => {
    const readyDetail = await pimpinanAgent.get(`/api/nominasi/${SEED_IDS.disposisiSelesai1}`);
    expect(readyDetail.status).toBe(200);
    expect(readyDetail.body.status_alur).toBe('DISPOSISI_DIPROSES');
    expect(readyDetail.body.disposisi_status).toBe('SELESAI');
    const readyRv: number = readyDetail.body.row_version;

    // 6a. Non-PIMPINAN gets 403
    for (const nonPimpinan of [verif1Agent, adminAgent]) {
      const r = await nonPimpinan.post(`/api/nominasi/${SEED_IDS.disposisiSelesai1}/endorse`).send({
        row_version: readyRv,
        password: 'PimpinanKtln!2026',
      });
      expect(r.status).toBe(403);
    }

    // 6b. Not ready (TERVERIFIKASI / disposisi_status !== SELESAI) gets 409
    const notReadyDetail = await pimpinanAgent.get(`/api/nominasi/${SEED_IDS.terverifikasi2}`);
    const notReadyRes = await pimpinanAgent
      .post(`/api/nominasi/${SEED_IDS.terverifikasi2}/endorse`)
      .send({
        row_version: notReadyDetail.body.row_version,
        password: 'PimpinanKtln!2026',
      });
    expect(notReadyRes.status).toBe(409);

    // 6c. Wrong password returns 401
    const wrongPassRes = await pimpinanAgent
      .post(`/api/nominasi/${SEED_IDS.disposisiSelesai1}/endorse`)
      .send({
        row_version: readyRv,
        password: 'WrongPassword!123',
      });
    expect(wrongPassRes.status).toBe(401);

    // 6d. Prepare a second ready nomination (SEED_IDS.terverifikasi2) and endorse both concurrently
    const prepAssign = await pimpinanAgent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi2}/dispose`)
      .send({
        row_version: notReadyDetail.body.row_version,
        action: 'ASSIGN_PIC',
        pic_user_id: USER_IDS.verifikator2,
        instruksi_disposisi: 'Siapkan untuk pengesahan paralel Tahap 04.',
      });
    expect(prepAssign.status).toBe(200);

    const prepProcess = await verif2Agent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi2}/dispose`)
      .send({
        row_version: prepAssign.body.row_version,
        disposisi_status: 'DIPROSES',
      });
    expect(prepProcess.status).toBe(200);

    const prepComplete = await verif2Agent
      .patch(`/api/nominasi/${SEED_IDS.terverifikasi2}/dispose`)
      .send({
        row_version: prepProcess.body.row_version,
        disposisi_status: 'SELESAI',
      });
    expect(prepComplete.status).toBe(200);
    const secondReadyRv: number = prepComplete.body.row_version;

    const [endorseRes, endorseSecondRes] = await Promise.all([
      pimpinanAgent.post(`/api/nominasi/${SEED_IDS.disposisiSelesai1}/endorse`).send({
        row_version: readyRv,
        password: 'PimpinanKtln!2026',
      }),
      pimpinanAgent.post(`/api/nominasi/${SEED_IDS.terverifikasi2}/endorse`).send({
        row_version: secondReadyRv,
        password: 'PimpinanKtln!2026',
      }),
    ]);

    expect(endorseRes.status).toBe(200);
    expect(endorseRes.body.status_alur).toBe('DISAHKAN');
    expect(endorseRes.body.pengesahan_nomor).toMatch(/^BSRE-SIM-\d{4}-\d{6}$/);
    expect(endorseRes.body.pengesahan_digest_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(endorseRes.body.pengesahan_mode).toBe(ENDORSEMENT_MODE_SIMULATION);
    expect(endorseRes.body.endorsed_at).toBeTruthy();
    expect(endorseRes.body.row_version).toBe(readyRv + 1);

    expect(endorseSecondRes.status).toBe(200);
    expect(endorseSecondRes.body.status_alur).toBe('DISAHKAN');
    expect(endorseSecondRes.body.pengesahan_nomor).toMatch(/^BSRE-SIM-\d{4}-\d{6}$/);
    expect(endorseSecondRes.body.pengesahan_digest_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(endorseSecondRes.body.pengesahan_mode).toBe(ENDORSEMENT_MODE_SIMULATION);
    expect(endorseSecondRes.body.pengesahan_nomor).not.toBe(endorseRes.body.pengesahan_nomor);

    // 6e. Audit log entry persisted & immutable trigger blocks UPDATE/DELETE on log_aktivitas
    const auditRes = await db.query<{ id: string; details_json: Record<string, unknown> }>(
      `SELECT id, details_json FROM log_aktivitas WHERE entity_id = $1 AND action = 'NOMINASI_ENDORSED' ORDER BY id DESC LIMIT 1`,
      [SEED_IDS.disposisiSelesai1],
    );
    expect(auditRes.rows).toHaveLength(1);
    expect(auditRes.rows[0].details_json.pengesahan_nomor).toBe(endorseRes.body.pengesahan_nomor);
    expect(auditRes.rows[0].details_json.pengesahan_digest_sha256).toBe(
      endorseRes.body.pengesahan_digest_sha256,
    );
    expect(auditRes.rows[0].details_json.pengesahan_mode).toBe(ENDORSEMENT_MODE_SIMULATION);

    await expect(
      db.query(`UPDATE log_aktivitas SET summary = 'tampered' WHERE id = $1`, [auditRes.rows[0].id]),
    ).rejects.toThrow(/append-only/i);

    await expect(
      db.query(`DELETE FROM log_aktivitas WHERE id = $1`, [auditRes.rows[0].id]),
    ).rejects.toThrow(/append-only/i);
  });

  it('Case 7: Optimistic lock row_version mismatch on /verify and /dispose returns 409 VERSION_CONFLICT', async () => {
    // 7a. Stale row_version on /verify
    const d1 = await verif1Agent.get(`/api/nominasi/${SEED_IDS.terdaftar2}`);
    const rv1: number = d1.body.row_version;

    const firstVerify = await verif1Agent.patch(`/api/nominasi/${SEED_IDS.terdaftar2}/verify`).send({
      row_version: rv1,
      target_status: 'TERVERIFIKASI',
      checklist_syarat: ALL_TRUE_CHECKLIST,
    });
    expect(firstVerify.status).toBe(200);
    expect(firstVerify.body.row_version).toBe(rv1 + 1);

    const staleVerify = await verif1Agent.patch(`/api/nominasi/${SEED_IDS.terdaftar2}/verify`).send({
      row_version: rv1,
      target_status: 'PERLU_REVISI',
      catatan_revisi_publik: 'Versi usang seharusnya ditolak',
    });
    expect(staleVerify.status).toBe(409);
    expect(staleVerify.body.error.code).toBe('VERSION_CONFLICT');

    // 7b. Stale row_version on /dispose
    const d2 = await pimpinanAgent.get(`/api/nominasi/${SEED_IDS.terdaftar2}`);
    const rv2: number = d2.body.row_version;

    const firstDispose = await pimpinanAgent.patch(`/api/nominasi/${SEED_IDS.terdaftar2}/dispose`).send({
      row_version: rv2,
      action: 'ASSIGN_PIC',
      pic_user_id: USER_IDS.verifikator2,
      instruksi_disposisi: 'Disposisi valid pertama',
    });
    expect(firstDispose.status).toBe(200);

    const staleDispose = await pimpinanAgent.patch(`/api/nominasi/${SEED_IDS.terdaftar2}/dispose`).send({
      row_version: rv2,
      action: 'DITOLAK',
      alasan_terminal: 'Versi usang seharusnya ditolak',
    });
    expect(staleDispose.status).toBe(409);
    expect(staleDispose.body.error.code).toBe('VERSION_CONFLICT');
  });

  it('Case 8: GET /api/nominasi/export-csv (single agency & all) outputs UTF-8 BOM, masked NIP, neutralizes =/+/-/@ formulas, and logs CSV_EXPORTED', async () => {
    const formulaAgency = '@InjectedAgency';
    const formulaNip = '199808082023011099';

    // Create records containing formula payloads in instansi_pengusul, nama_peserta, and perihal
    const createFormulaRes = await verif1Agent
      .post('/api/nominasi')
      .field('nomor_surat', 'B-CSV-01/KTLN/2026')
      .field('tanggal_surat', '2026-04-05')
      .field('tahun_anggaran', '2026')
      .field('perihal', '=SUM(A1:A2)')
      .field('instansi_pengusul', formulaAgency)
      .field('nama_peserta', '+CMD|calc')
      .field('nip_peserta', formulaNip)
      .field('jabatan_peserta', '-1+1')
      .field('kategori_id', SEED_IDS.kategoriMagister)
      .field('negara_mitra_id', SEED_IDS.negaraJpn)
      .attach('pdf', makePdfBuffer('BB04-Case8-CSV'), 'csv-formula.pdf');
    expect(createFormulaRes.status).toBe(201);

    // 8a. Single agency export
    const agencyCsvRes = await pimpinanAgent
      .get('/api/nominasi/export-csv')
      .query({ instansi_pengusul: formulaAgency });

    expect(agencyCsvRes.status).toBe(200);
    expect(agencyCsvRes.headers['content-type']).toContain('text/csv');
    expect(agencyCsvRes.headers['content-disposition']).toContain('attachment');
    expect(agencyCsvRes.text.startsWith('\uFEFF')).toBe(true);
    expect(agencyCsvRes.text).toContain("'=SUM(A1:A2)");
    expect(agencyCsvRes.text).toContain("'+CMD|calc");
    expect(agencyCsvRes.text).toContain("'-1+1");
    expect(agencyCsvRes.text).toContain("'@InjectedAgency");
    expect(agencyCsvRes.text).toContain('**************1099');
    expect(agencyCsvRes.text).not.toContain(formulaNip);

    // 8b. All agencies export
    const allCsvRes = await adminAgent.get('/api/nominasi/export-csv');
    expect(allCsvRes.status).toBe(200);
    expect(allCsvRes.text.startsWith('\uFEFF')).toBe(true);
    expect(allCsvRes.text).toContain('B-CSV-01/KTLN/2026');
    expect(allCsvRes.text).toContain(STANDARD_AGENCIES[0]);
    expect(allCsvRes.text).not.toContain('199001012020011001');

    // 8c. CSV_EXPORTED entries written to log_aktivitas
    const exportLogs = await db.query<{ action: string; details_json: Record<string, unknown> }>(
      `SELECT action, details_json FROM log_aktivitas WHERE action = 'CSV_EXPORTED' ORDER BY id DESC LIMIT 2`,
    );
    expect(exportLogs.rows).toHaveLength(2);
  });
});
