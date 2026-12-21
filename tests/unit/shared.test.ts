import { describe, expect, it } from 'vitest';
import {
  CHECKLIST_KEYS,
  DISPOSISI_STATUS,
  INTERNAL_ROLE_CODES,
  ROLE_CODES,
  SCHOLARSHIP_CATEGORIES,
  STANDARD_AGENCIES,
  STATUS_ALUR,
} from '../../shared/constants';
import { canTransition, projectPublicStages } from '../../shared/fsm';
import {
  maskNipOfficer,
  maskNipPublic,
  normalizeNomorSurat,
  scrubSensitiveText,
} from '../../shared/privacy';

describe('shared constants', () => {
  it('defines exact 6 pure scholarship categories, 5 checklist keys, 3 roles, and standard agencies', () => {
    expect(SCHOLARSHIP_CATEGORIES).toHaveLength(6);
    expect(SCHOLARSHIP_CATEGORIES).toContain('Beasiswa Magister Bilateral');
    expect(SCHOLARSHIP_CATEGORIES).toContain('Pelatihan Kepemimpinan Global');
    expect(CHECKLIST_KEYS).toHaveLength(5);
    expect(INTERNAL_ROLE_CODES).toEqual(['ADMIN', 'VERIFIKATOR', 'PIMPINAN']);
    expect(ROLE_CODES).toEqual(['ADMIN', 'VERIFIKATOR', 'PIMPINAN', 'PESERTA']);
    expect(STATUS_ALUR).toHaveLength(8);
    expect(DISPOSISI_STATUS).toEqual(['BELUM', 'BARU', 'DIPROSES', 'SELESAI']);
    expect(STANDARD_AGENCIES.length).toBeGreaterThanOrEqual(10);
  });
});

describe('shared privacy & fsm', () => {
  it('masks first 14 digits of 18-digit NIP', () => {
    expect(maskNipPublic('199103152019031003')).toBe('**************1003');
    expect(maskNipOfficer('198801012015021001')).toBe('**************1001');
  });

  it('normalizes nomor_surat case, edges, and repeated spaces', () => {
    expect(normalizeNomorSurat('  b-104 / ktln / setneg / 2026  ')).toBe(
      'B-104 / KTLN / SETNEG / 2026',
    );
  });

  it('scrubs 18-digit NIPs from log text without altering normal numbers', () => {
    const scrubbed = scrubSensitiveText('Gagal simpan NIP 199103152019031003 pada tahun 2026');
    expect(scrubbed).not.toContain('199103152019031003');
    expect(scrubbed).toContain('**************1003');
    expect(scrubbed).toContain('2026');
  });

  it('enforces Separation of Duties in canTransition and projects 4 stages', () => {
    expect(canTransition('TERDAFTAR', 'TERVERIFIKASI', 'VERIFIKATOR')).toBe(true);
    expect(canTransition('TERDAFTAR', 'TERVERIFIKASI', 'ADMIN')).toBe(false);
    expect(canTransition('TERDAFTAR', 'DITOLAK', 'VERIFIKATOR')).toBe(false);
    expect(canTransition('TERDAFTAR', 'DIBATALKAN', 'ADMIN')).toBe(true);
    expect(canTransition('TERVERIFIKASI', 'DISPOSISI_BARU', 'PIMPINAN')).toBe(true);
    expect(canTransition('TERVERIFIKASI', 'DISPOSISI_BARU', 'VERIFIKATOR')).toBe(false);
    expect(canTransition('DISPOSISI_DIPROSES', 'DISAHKAN', 'PIMPINAN')).toBe(true);
    expect(canTransition('DISPOSISI_DIPROSES', 'PERLU_REVISI', 'PIMPINAN')).toBe(true);
    expect(canTransition('DISAHKAN', 'DIBATALKAN', 'ADMIN')).toBe(false);

    const stage4 = projectPublicStages({
      status_alur: 'DISAHKAN',
      disposisi_status: 'SELESAI',
      catatan_revisi_publik: null,
      alasan_terminal: null,
      terminal_from_status: null,
      pengesahan_nomor: 'BSRE-SIM-2026-000001',
    });
    expect(stage4.currentStage).toBe(4);
    expect(stage4.stages).toHaveLength(4);
    expect(stage4.stages[3].status).toBe('completed');
    expect(stage4.endorsementNumber).toBe('BSRE-SIM-2026-000001');
    expect(stage4.endorsementMode).toBe('OFFLINE_SIMULATION');

    const revision = projectPublicStages({
      status_alur: 'PERLU_REVISI',
      disposisi_status: 'BELUM',
      catatan_revisi_publik: 'Lampirkan LoA terbaru',
      alasan_terminal: null,
      terminal_from_status: null,
      pengesahan_nomor: null,
    });
    expect(revision.currentStage).toBe(2);
    expect(revision.stages[1].status).toBe('revision');
    expect(revision.revisionNote).toBe('Lampirkan LoA terbaru');

    const rejected = projectPublicStages({
      status_alur: 'DITOLAK',
      disposisi_status: 'DIPROSES',
      catatan_revisi_publik: null,
      alasan_terminal: 'Kuota instansi terpenuhi',
      terminal_from_status: 'DISPOSISI_DIPROSES',
      pengesahan_nomor: null,
    });
    expect(rejected.isTerminal).toBe(true);
    expect(rejected.currentStage).toBe(3);
    expect(rejected.stages[2].status).toBe('rejected');
    expect(rejected.terminalReason).toBe('Kuota instansi terpenuhi');
  });
});
