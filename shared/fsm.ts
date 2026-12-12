import {
  ENDORSEMENT_MODE_SIMULATION,
  ENDORSEMENT_SIMULATION_LABEL,
} from './constants';
import type {
  PublicStageInput,
  PublicStageItem,
  PublicStageResult,
  RoleCode,
  StatusAlur,
} from './types';

type TransitionRules = Partial<Record<StatusAlur, readonly RoleCode[]>>;

const FSM_TRANSITIONS: Record<StatusAlur, TransitionRules> = {
  TERDAFTAR: {
    PERLU_REVISI: ['VERIFIKATOR'],
    TERVERIFIKASI: ['VERIFIKATOR'],
    DIBATALKAN: ['ADMIN'],
  },
  PERLU_REVISI: {
    PERLU_REVISI: ['VERIFIKATOR'],
    TERVERIFIKASI: ['VERIFIKATOR'],
    DIBATALKAN: ['ADMIN'],
  },
  TERVERIFIKASI: {
    DISPOSISI_BARU: ['PIMPINAN'],
    PERLU_REVISI: ['VERIFIKATOR'],
    DITOLAK: ['PIMPINAN'],
  },
  DISPOSISI_BARU: {
    DISPOSISI_DIPROSES: ['PIMPINAN', 'VERIFIKATOR'],
    DITOLAK: ['PIMPINAN'],
  },
  DISPOSISI_DIPROSES: {
    DISAHKAN: ['PIMPINAN'],
    PERLU_REVISI: ['PIMPINAN'],
    DITOLAK: ['PIMPINAN'],
  },
  DISAHKAN: {},
  DITOLAK: {},
  DIBATALKAN: {},
};

export function canTransition(from: StatusAlur, to: StatusAlur, role: RoleCode): boolean {
  const allowedRoles = FSM_TRANSITIONS[from]?.[to];
  if (!allowedRoles) {
    return false;
  }
  return allowedRoles.includes(role);
}

const STAGE_TEMPLATES: ReadonlyArray<Pick<PublicStageItem, 'stage' | 'code' | 'label'>> = [
  { stage: 1, code: 'REGISTRASI', label: '01 Registrasi Surat' },
  { stage: 2, code: 'VERIFIKASI', label: '02 Verifikasi KTLN' },
  { stage: 3, code: 'DISPOSISI', label: '03 Disposisi Pimpinan' },
  { stage: 4, code: 'PENGESAHAN', label: '04 Pengesahan Akhir' },
];

function createStages(
  statuses: [
    PublicStageItem['status'],
    PublicStageItem['status'],
    PublicStageItem['status'],
    PublicStageItem['status'],
  ],
  descriptions: [string, string, string, string],
): PublicStageItem[] {
  return STAGE_TEMPLATES.map((tpl, index) => ({
    ...tpl,
    status: statuses[index],
    description: descriptions[index],
  }));
}

function resolveRejectionStage(terminalFromStatus: StatusAlur | null): 2 | 3 {
  if (terminalFromStatus === 'TERDAFTAR' || terminalFromStatus === 'PERLU_REVISI') {
    return 2;
  }
  return 3;
}

export function projectPublicStages(record: PublicStageInput): PublicStageResult {
  const {
    status_alur,
    disposisi_status,
    catatan_revisi_publik,
    alasan_terminal,
    terminal_from_status,
    pengesahan_nomor,
  } = record;

  switch (status_alur) {
    case 'TERDAFTAR':
      return {
        currentStage: 1,
        isTerminal: false,
        rejectedAtStage: null,
        revisionNote: null,
        terminalReason: null,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages: createStages(
          ['completed', 'waiting', 'pending', 'pending'],
          [
            'Berkas pengusulan dan PDF resmi telah tercatat.',
            'Menunggu pemeriksaan 5 syarat administrasi oleh Tim Verifikator.',
            'Menunggu telaah dan disposisi Pimpinan Biro KTLN.',
            'Menunggu penerbitan pengesahan akhir.',
          ],
        ),
      };

    case 'PERLU_REVISI':
      return {
        currentStage: 2,
        isTerminal: false,
        rejectedAtStage: null,
        revisionNote: catatan_revisi_publik,
        terminalReason: null,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages: createStages(
          ['completed', 'revision', 'pending', 'pending'],
          [
            'Berkas pengusulan telah teregistrasi.',
            catatan_revisi_publik
              ? `Perlu Revisi: ${catatan_revisi_publik}`
              : 'Perlu perbaikan kelengkapan dokumen oleh instansi pengusul.',
            'Menunggu penyelesaian revisi verifikasi.',
            'Menunggu penerbitan pengesahan akhir.',
          ],
        ),
      };

    case 'TERVERIFIKASI':
      return {
        currentStage: 2,
        isTerminal: false,
        rejectedAtStage: null,
        revisionNote: null,
        terminalReason: null,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages: createStages(
          ['completed', 'completed', 'waiting', 'pending'],
          [
            'Berkas pengusulan telah teregistrasi.',
            '5 butir syarat administrasi dinyatakan lengkap (Terverifikasi).',
            'Menunggu penunjukan PIC dan disposisi Pimpinan Biro KTLN.',
            'Menunggu penerbitan pengesahan akhir.',
          ],
        ),
      };

    case 'DISPOSISI_BARU':
      return {
        currentStage: 3,
        isTerminal: false,
        rejectedAtStage: null,
        revisionNote: null,
        terminalReason: null,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages: createStages(
          ['completed', 'completed', 'in_progress', 'pending'],
          [
            'Berkas pengusulan telah teregistrasi.',
            'Verifikasi kelengkapan 5 syarat selesai.',
            'Disposisi pimpinan diterbitkan (Baru) dan menunggu tindak lanjut PIC.',
            'Menunggu penerbitan pengesahan akhir.',
          ],
        ),
      };

    case 'DISPOSISI_DIPROSES':
      return {
        currentStage: 3,
        isTerminal: false,
        rejectedAtStage: null,
        revisionNote: null,
        terminalReason: null,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages: createStages(
          ['completed', 'completed', 'in_progress', 'pending'],
          [
            'Berkas pengusulan telah teregistrasi.',
            'Verifikasi kelengkapan 5 syarat selesai.',
            disposisi_status === 'SELESAI'
              ? 'Disposisi pimpinan selesai ditindaklanjuti, siap pengesahan akhir.'
              : 'Disposisi pimpinan sedang diproses oleh PIC.',
            'Menunggu penerbitan pengesahan akhir.',
          ],
        ),
      };

    case 'DISAHKAN':
      return {
        currentStage: 4,
        isTerminal: true,
        rejectedAtStage: null,
        revisionNote: null,
        terminalReason: null,
        endorsementNumber: pengesahan_nomor,
        endorsementMode: ENDORSEMENT_MODE_SIMULATION,
        endorsementLabel: ENDORSEMENT_SIMULATION_LABEL,
        stages: createStages(
          ['completed', 'completed', 'completed', 'completed'],
          [
            'Berkas pengusulan telah teregistrasi.',
            'Verifikasi kelengkapan 5 syarat selesai.',
            'Disposisi Pimpinan Biro KTLN selesai.',
            pengesahan_nomor
              ? `Disahkan (${pengesahan_nomor}) - ${ENDORSEMENT_SIMULATION_LABEL}.`
              : `Disahkan - ${ENDORSEMENT_SIMULATION_LABEL}.`,
          ],
        ),
      };

    case 'DITOLAK': {
      const rejectedStage = resolveRejectionStage(terminal_from_status);
      const reasonText = alasan_terminal
        ? `Ditolak: ${alasan_terminal}`
        : 'Nominasi dinyatakan ditolak pada tahap peninjauan.';
      return {
        currentStage: rejectedStage,
        isTerminal: true,
        rejectedAtStage: rejectedStage,
        revisionNote: null,
        terminalReason: alasan_terminal,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages:
          rejectedStage === 2
            ? createStages(
                ['completed', 'rejected', 'pending', 'pending'],
                [
                  'Berkas pengusulan telah teregistrasi.',
                  reasonText,
                  'Proses dihentikan.',
                  'Proses dihentikan.',
                ],
              )
            : createStages(
                ['completed', 'completed', 'rejected', 'pending'],
                [
                  'Berkas pengusulan telah teregistrasi.',
                  'Verifikasi kelengkapan 5 syarat selesai.',
                  reasonText,
                  'Proses dihentikan.',
                ],
              ),
      };
    }

    case 'DIBATALKAN':
      return {
        currentStage: 1,
        isTerminal: true,
        rejectedAtStage: 1,
        revisionNote: null,
        terminalReason: alasan_terminal,
        endorsementNumber: null,
        endorsementMode: null,
        endorsementLabel: null,
        stages: createStages(
          ['rejected', 'pending', 'pending', 'pending'],
          [
            alasan_terminal ? `Dibatalkan: ${alasan_terminal}` : 'Nominasi dibatalkan.',
            'Proses dihentikan.',
            'Proses dihentikan.',
            'Proses dihentikan.',
          ],
        ),
      };
  }
}
