import { ENDORSEMENT_SIMULATION_LABEL } from '@shared/constants';

export interface WorkflowStageSummary {
  step: string;
  title: string;
  description: string;
}

export const WORKFLOW_STAGES: readonly WorkflowStageSummary[] = [
  {
    step: '01',
    title: 'Terdaftar (Registrasi Surat & PDF)',
    description:
      'Tim Verifikator mencatat surat pengantar K/L/Pemda beserta 1 bundel PDF resmi (maksimal 10 MB) dengan pencegahan duplikasi otomatis.',
  },
  {
    step: '02',
    title: 'Verifikasi Kelengkapan (5 Syarat)',
    description:
      'Pemeriksaan surat pengantar, SK/NIP ASN, LoA/undangan donor, sertifikat bahasa, dan surat izin/tugas belajar dengan siklus revisi in-place.',
  },
  {
    step: '03',
    title: 'Disposisi & Telaah Pimpinan',
    description:
      'Pimpinan Biro KTLN menunjuk analis penanggung jawab (PIC), memberi instruksi tindak lanjut, dan memantau status penyelesaian.',
  },
  {
    step: '04',
    title: 'Pengesahan Elektronik',
    description: `${ENDORSEMENT_SIMULATION_LABEL} dengan konfirmasi ulang kata sandi Pimpinan dan pencatatan digest SHA-256 pada log audit.`,
  },
];
