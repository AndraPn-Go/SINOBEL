import type { ChecklistKey, ScholarshipCategoryType } from './types';

export interface ScholarshipDynamicField {
  key: string;
  label: string;
  placeholder: string;
  required: boolean;
  type?: 'text' | 'number' | 'textarea';
}

export interface ScholarshipFormConfig {
  description: string;
  documentHint: string;
  checklistLabels: Record<ChecklistKey, string>;
  fields: readonly ScholarshipDynamicField[];
}

export const SCHOLARSHIP_FORM_CONFIGS: Record<ScholarshipCategoryType, ScholarshipFormConfig> = {
  'Beasiswa Magister Bilateral': {
    description:
      'Program pendidikan jenjang S2 luar negeri melalui skema kerja sama bilateral antar-pemerintah.',
    documentHint:
      'Satukan surat pengantar K/L/Pemda, SK & NIP ASN, LoA universitas mitra, sertifikat bahasa (IELTS/TOEFL), dan ijazah S1 dalam 1 PDF (maks. 10 MB).',
    checklistLabels: {
      surat_pengantar_kl: 'Surat Pengantar K/L/Pemda',
      sk_nip_asn: 'SK Pengangkatan & NIP ASN',
      loa_undangan_donor: 'LoA / Undangan Universitas Mitra S2',
      sertifikat_bahasa: 'Sertifikat Bahasa Asing (IELTS/TOEFL)',
      surat_tugas_belajar: 'Surat Izin Tugas Belajar & Ijazah S1',
    },
    fields: [
      {
        key: 'universitas_tujuan',
        label: 'Universitas Tujuan',
        placeholder: 'Contoh: University of Tokyo',
        required: true,
        type: 'text',
      },
      {
        key: 'program_studi',
        label: 'Program Studi Magister (S2)',
        placeholder: 'Contoh: Public Policy',
        required: true,
        type: 'text',
      },
    ],
  },
  'Beasiswa Doktoral Bilateral': {
    description:
      'Program pendidikan jenjang S3 luar negeri untuk peningkatan kapasitas riset dan kebijakan ASN.',
    documentHint:
      'Satukan surat pengantar, SK & NIP ASN, LoA atau dukungan promotor S3, proposal riset disertasi + sertifikat bahasa, serta ijazah S2 dalam 1 PDF (maks. 10 MB).',
    checklistLabels: {
      surat_pengantar_kl: 'Surat Pengantar K/L/Pemda',
      sk_nip_asn: 'SK Pengangkatan & NIP ASN',
      loa_undangan_donor: 'LoA / Surat Dukungan Promotor S3',
      sertifikat_bahasa: 'Sertifikat Bahasa & Proposal Riset',
      surat_tugas_belajar: 'Surat Tugas Belajar & Ijazah S2',
    },
    fields: [
      {
        key: 'universitas_tujuan',
        label: 'Universitas Tujuan',
        placeholder: 'Contoh: Technical University of Munich',
        required: true,
        type: 'text',
      },
      {
        key: 'judul_riset',
        label: 'Rencana Judul / Fokus Disertasi',
        placeholder: 'Ringkasan topik riset doktoral yang diajukan',
        required: true,
        type: 'textarea',
      },
    ],
  },
  'Beasiswa Multilateral': {
    description:
      'Program beasiswa luar negeri yang dikelola bersama organisasi atau lembaga donor multilateral.',
    documentHint:
      'Satukan surat pengantar K/L/Pemda, SK & NIP ASN, konfirmasi nominasi lembaga multilateral, sertifikat bahasa, dan surat izin tugas belajar dalam 1 PDF (maks. 10 MB).',
    checklistLabels: {
      surat_pengantar_kl: 'Surat Pengantar K/L/Pemda',
      sk_nip_asn: 'SK Pengangkatan & NIP ASN',
      loa_undangan_donor: 'Konfirmasi Nominasi Donor Multilateral',
      sertifikat_bahasa: 'Sertifikat Kemampuan Bahasa Asing',
      surat_tugas_belajar: 'Surat Izin / Tugas Belajar Instansi',
    },
    fields: [
      {
        key: 'lembaga_multilateral',
        label: 'Organisasi / Lembaga Donor Multilateral',
        placeholder: 'Contoh: World Bank / ADB / ASEAN',
        required: true,
        type: 'text',
      },
      {
        key: 'program_studi',
        label: 'Program / Bidang Studi',
        placeholder: 'Contoh: Economic Development',
        required: true,
        type: 'text',
      },
    ],
  },
  'Short Course & Pelatihan Teknis': {
    description:
      'Pelatihan jangka pendek dan bimbingan teknis spesifik sektor dari mitra luar negeri.',
    documentHint:
      'Satukan surat pengantar, SK & NIP ASN, undangan resmi pelatihan mitra, bukti kemampuan bahasa kerja, dan surat tugas penerapan dalam 1 PDF (maks. 10 MB).',
    checklistLabels: {
      surat_pengantar_kl: 'Surat Pengantar K/L/Pemda',
      sk_nip_asn: 'SK Pengangkatan & NIP ASN',
      loa_undangan_donor: 'Undangan Resmi Pelatihan Mitra',
      sertifikat_bahasa: 'Keterangan Kemampuan Bahasa Kerja',
      surat_tugas_belajar: 'Surat Tugas & Komitmen Penerapan',
    },
    fields: [
      {
        key: 'topik_pelatihan',
        label: 'Topik Pelatihan Teknis',
        placeholder: 'Contoh: Public Financial Management',
        required: true,
        type: 'text',
      },
      {
        key: 'durasi_hari',
        label: 'Estimasi Durasi (Hari)',
        placeholder: 'Contoh: 14',
        required: true,
        type: 'number',
      },
    ],
  },
  'Fellowship & Riset Internasional': {
    description:
      'Program pertukaran peneliti, visiting fellowship, dan kolaborasi kajian kebijakan internasional.',
    documentHint:
      'Satukan surat pengantar, SK ASN/peneliti, surat undangan host institution, ringkasan rencana riset + bahasa, dan surat izin riset dalam 1 PDF (maks. 10 MB).',
    checklistLabels: {
      surat_pengantar_kl: 'Surat Pengantar K/L/Pemda',
      sk_nip_asn: 'SK Jabatan & NIP ASN / Peneliti',
      loa_undangan_donor: 'Surat Undangan Host Institution',
      sertifikat_bahasa: 'Ringkasan Rencana Riset & Bahasa',
      surat_tugas_belajar: 'Surat Izin Riset / Tugas Instansi',
    },
    fields: [
      {
        key: 'institusi_tuan_rumah',
        label: 'Institusi Tuan Rumah (Host)',
        placeholder: 'Contoh: Fraunhofer Institute',
        required: true,
        type: 'text',
      },
      {
        key: 'topik_riset',
        label: 'Topik Kolaborasi Riset',
        placeholder: 'Jelaskan fokus kajian kebijakan atau riset',
        required: true,
        type: 'textarea',
      },
    ],
  },
  'Pelatihan Kepemimpinan Global': {
    description:
      'Program penguatan kepemimpinan birokrasi dan tata kelola pemerintahan tingkat global.',
    documentHint:
      'Satukan surat pengantar pimpinan K/L/Pemda, SK jabatan & NIP ASN, undangan program global, bukti bahasa Inggris, dan surat rekomendasi instansi dalam 1 PDF (maks. 10 MB).',
    checklistLabels: {
      surat_pengantar_kl: 'Surat Pengantar Pimpinan K/L/Pemda',
      sk_nip_asn: 'SK Jabatan & NIP ASN',
      loa_undangan_donor: 'Undangan Resmi Program Kepemimpinan',
      sertifikat_bahasa: 'Bukti Kemampuan Bahasa Inggris',
      surat_tugas_belajar: 'Surat Rekomendasi & Tugas Instansi',
    },
    fields: [
      {
        key: 'jabatan_strategis',
        label: 'Jabatan Strategis Saat Ini',
        placeholder: 'Contoh: Kepala Bagian / Analis Madya',
        required: true,
        type: 'text',
      },
      {
        key: 'program_kepemimpinan',
        label: 'Nama Program Kepemimpinan Global',
        placeholder: 'Contoh: Executive Leadership Fellowship',
        required: true,
        type: 'text',
      },
    ],
  },
};

export function getScholarshipFormConfig(
  category: ScholarshipCategoryType | string | undefined,
): ScholarshipFormConfig {
  if (category && category in SCHOLARSHIP_FORM_CONFIGS) {
    return SCHOLARSHIP_FORM_CONFIGS[category as ScholarshipCategoryType];
  }
  return SCHOLARSHIP_FORM_CONFIGS['Beasiswa Magister Bilateral'];
}
