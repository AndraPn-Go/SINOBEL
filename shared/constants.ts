export const INTERNAL_ROLE_CODES = ['ADMIN', 'VERIFIKATOR', 'PIMPINAN'] as const;

export const ROLE_CODES = ['ADMIN', 'VERIFIKATOR', 'PIMPINAN', 'PESERTA'] as const;

export const ROLE_LABELS: Record<(typeof ROLE_CODES)[number], string> = {
  ADMIN: 'Administrator',
  VERIFIKATOR: 'Tim Verifikator / Staf Beasiswa',
  PIMPINAN: 'Pimpinan Biro KTLN',
  PESERTA: 'Peserta / ASN Pengusul',
};

export const STATUS_ALUR = [
  'TERDAFTAR',
  'PERLU_REVISI',
  'TERVERIFIKASI',
  'DISPOSISI_BARU',
  'DISPOSISI_DIPROSES',
  'DISAHKAN',
  'DITOLAK',
  'DIBATALKAN',
] as const;

export const DISPOSISI_STATUS = ['BELUM', 'BARU', 'DIPROSES', 'SELESAI'] as const;

export const SCHOLARSHIP_CATEGORIES = [
  'Beasiswa Magister Bilateral',
  'Beasiswa Doktoral Bilateral',
  'Beasiswa Multilateral',
  'Short Course & Pelatihan Teknis',
  'Fellowship & Riset Internasional',
  'Pelatihan Kepemimpinan Global',
] as const;

export const CHECKLIST_KEYS = [
  'surat_pengantar_kl',
  'sk_nip_asn',
  'loa_undangan_donor',
  'sertifikat_bahasa',
  'surat_tugas_belajar',
] as const;

export const CHECKLIST_LABELS: Record<(typeof CHECKLIST_KEYS)[number], string> = {
  surat_pengantar_kl: 'Surat Pengantar K/L/Pemda',
  sk_nip_asn: 'SK Pengangkatan & NIP ASN',
  loa_undangan_donor: 'LoA / Undangan Resmi Lembaga Donor',
  sertifikat_bahasa: 'Sertifikat Kemampuan Bahasa Asing',
  surat_tugas_belajar: 'Surat Izin / Tugas Belajar Instansi',
};

export const SKEMA_KEMITRAAN = ['BILATERAL', 'MULTILATERAL'] as const;

export const STANDARD_AGENCIES = [
  'Kementerian Sekretariat Negara',
  'Kementerian Keuangan',
  'Kementerian Luar Negeri',
  'Kementerian Pendidikan Tinggi, Sains, dan Teknologi',
  'Kementerian Kesehatan',
  'Kementerian Komunikasi dan Digital',
  'Kementerian Perencanaan Pembangunan Nasional / Bappenas',
  'Kementerian Dalam Negeri',
  'Kementerian Pertanian',
  'Kementerian Energi dan Sumber Daya Mineral',
  'Badan Kepegawaian Negara (BKN)',
  'Lembaga Administrasi Negara (LAN)',
  'Badan Riset dan Inovasi Nasional (BRIN)',
  'Badan Pengawasan Keuangan dan Pembangunan (BPKP)',
  'Pemerintah Provinsi DKI Jakarta',
  'Pemerintah Provinsi Jawa Barat',
] as const;

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

export const ENDORSEMENT_MODE_SIMULATION = 'OFFLINE_SIMULATION' as const;
export const ENDORSEMENT_SIMULATION_LABEL =
  'Simulasi Pengesahan Elektronik Lokal (Pra-Integrasi BSrE-BSSN)' as const;
