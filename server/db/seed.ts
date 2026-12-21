import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ENDORSEMENT_MODE_SIMULATION,
  ROLE_LABELS,
  STANDARD_AGENCIES,
} from '../../shared/constants';
import { normalizeNomorSurat } from '../../shared/privacy';
import type { ChecklistSyarat, DisposisiStatus, RoleCode, StatusAlur } from '../../shared/types';
import { loadConfig } from '../config';
import { recordAuditLog } from '../services/audit';
import { hashPassword } from '../services/password';
import { createDbAdapter, type DbAdapter } from './adapter';

const USER_IDS = {
  admin: '11111111-1111-4111-8111-111111111101',
  verifikator1: '11111111-1111-4111-8111-111111111102',
  verifikator2: '11111111-1111-4111-8111-111111111103',
  pimpinan: '11111111-1111-4111-8111-111111111104',
} as const;

const KATEGORI_IDS = {
  magisterBilateral: '22222222-2222-4222-8222-222222222201',
  doktoralBilateral: '22222222-2222-4222-8222-222222222202',
  multilateral: '22222222-2222-4222-8222-222222222203',
  shortCourse: '22222222-2222-4222-8222-222222222204',
  fellowship: '22222222-2222-4222-8222-222222222205',
  kepemimpinan: '22222222-2222-4222-8222-222222222206',
} as const;

const NEGARA_IDS = {
  jpn: '33333333-3333-4333-8333-333333333301',
  aus: '33333333-3333-4333-8333-333333333302',
  gbr: '33333333-3333-4333-8333-333333333303',
  deu: '33333333-3333-4333-8333-333333333304',
  usa: '33333333-3333-4333-8333-333333333305',
  kor: '33333333-3333-4333-8333-333333333306',
  eur: '33333333-3333-4333-8333-333333333307',
  wbg: '33333333-3333-4333-8333-333333333308',
} as const;

const ALL_FALSE_CHECKLIST: ChecklistSyarat = {
  surat_pengantar_kl: false,
  sk_nip_asn: false,
  loa_undangan_donor: false,
  sertifikat_bahasa: false,
  surat_tugas_belajar: false,
};

const ALL_TRUE_CHECKLIST: ChecklistSyarat = {
  surat_pengantar_kl: true,
  sk_nip_asn: true,
  loa_undangan_donor: true,
  sertifikat_bahasa: true,
  surat_tugas_belajar: true,
};

function buildMinimalPdfBuffer(title: string): Buffer {
  const safeTitle = title.replace(/[()\\]/g, '');
  const streamContent = `BT /F1 12 Tf 50 750 Td (SINOBEL Sample Bundle: ${safeTitle}) Tj ET`;
  const obj1 = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  const obj2 = '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n';
  const obj3 =
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n';
  const obj4 = `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'ascii')} >>\nstream\n${streamContent}\nendstream\nendobj\n`;
  const obj5 = '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n';

  const header = '%PDF-1.4\n';
  const bodyParts = [obj1, obj2, obj3, obj4, obj5];
  const offsets: number[] = [];
  let currentOffset = Buffer.byteLength(header, 'ascii');
  for (const part of bodyParts) {
    offsets.push(currentOffset);
    currentOffset += Buffer.byteLength(part, 'ascii');
  }

  const xrefStart = currentOffset;
  const xrefLines = [
    'xref',
    `0 ${bodyParts.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ].join('\n');

  const trailer = `\ntrailer\n<< /Size ${bodyParts.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(header + bodyParts.join('') + xrefLines + trailer, 'ascii');
}

interface SeedNominasiSpec {
  id: string;
  nomor_surat: string;
  tanggal_surat: string;
  tahun_anggaran: number;
  perihal: string;
  instansi_pengusul: string;
  nama_peserta: string;
  nip_peserta: string;
  jabatan_peserta: string;
  kategori_id: string;
  negara_mitra_id: string;
  pdf_original_name: string;
  pdf_storage_key: string;
  status_alur: StatusAlur;
  checklist_syarat: ChecklistSyarat;
  verifikator_id: string | null;
  catatan_verifikasi_internal: string | null;
  catatan_revisi_publik: string | null;
  verified_at: string | null;
  disposisi_status: DisposisiStatus;
  pic_user_id: string | null;
  instruksi_disposisi: string | null;
  pimpinan_id: string | null;
  disposed_at: string | null;
  pengesahan_nomor: string | null;
  pengesahan_mode: string | null;
  endorsed_at: string | null;
  alasan_terminal: string | null;
  terminal_from_status: StatusAlur | null;
  created_by: string;
}

const ALUMNI_SEED = [
  {
    id: '55555555-5555-4555-8555-555555555501',
    nama_lengkap: 'Dr. Raka Mahendra (Data Simulasi)',
    instansi: STANDARD_AGENCIES[0],
    kategori_id: KATEGORI_IDS.doktoralBilateral,
    negara_mitra_id: NEGARA_IDS.deu,
    kampus_lembaga: 'Technical University of Munich',
    tahun_lulus: 2025,
    ringkasan_capaian:
      'Menyelesaikan riset tata kelola digital layanan publik dan kini mengoordinasikan transformasi SPBE.',
  },
  {
    id: '55555555-5555-4555-8555-555555555502',
    nama_lengkap: 'Nadia Kusumaningrum, M.PP. (Data Simulasi)',
    instansi: STANDARD_AGENCIES[1],
    kategori_id: KATEGORI_IDS.magisterBilateral,
    negara_mitra_id: NEGARA_IDS.jpn,
    kampus_lembaga: 'University of Tokyo',
    tahun_lulus: 2024,
    ringkasan_capaian:
      'Fokus pada kebijakan pembiayaan iklim dan kemitraan ekonomi kawasan Asia Pasifik.',
  },
  {
    id: '55555555-5555-4555-8555-555555555503',
    nama_lengkap: 'Fajar Wibisono, M.Sc. (Data Simulasi)',
    instansi: STANDARD_AGENCIES[6],
    kategori_id: KATEGORI_IDS.multilateral,
    negara_mitra_id: NEGARA_IDS.gbr,
    kampus_lembaga: 'London School of Economics',
    tahun_lulus: 2025,
    ringkasan_capaian:
      'Merumuskan kerangka evaluasi pembangunan daerah berbasis data melalui skema multilateral.',
  },
  {
    id: '55555555-5555-4555-8555-555555555504',
    nama_lengkap: 'Larasati Dewi (Data Simulasi)',
    instansi: STANDARD_AGENCIES[10],
    kategori_id: KATEGORI_IDS.kepemimpinan,
    negara_mitra_id: NEGARA_IDS.kor,
    kampus_lembaga: 'KOICA Fellowship Institute',
    tahun_lulus: 2026,
    ringkasan_capaian:
      'Memperkuat program manajemen talenta aparatur dan kepemimpinan birokrasi adaptif.',
  },
] as const;

export async function ensureAlumniSeeded(db: DbAdapter): Promise<number> {
  const countRes = await db.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM alumni');
  if ((countRes.rows[0]?.cnt ?? 0) > 0) {
    return 0;
  }
  const adminRes = await db.query<{ id: string }>(
    `SELECT u.id
     FROM users u
     INNER JOIN roles r ON r.id = u.role_id
     WHERE r.code = 'ADMIN'
     ORDER BY u.created_at ASC
     LIMIT 1`,
  );
  const createdBy = adminRes.rows[0]?.id ?? null;
  if (!createdBy) {
    return 0;
  }
  let inserted = 0;
  for (const a of ALUMNI_SEED) {
    const res = await db.query(
      `INSERT INTO alumni (
         id, nama_lengkap, instansi, kategori_id, negara_mitra_id,
         kampus_lembaga, tahun_lulus, ringkasan_capaian, tampil_publik, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9)
       ON CONFLICT (id) DO NOTHING`,
      [
        a.id,
        a.nama_lengkap,
        a.instansi,
        a.kategori_id,
        a.negara_mitra_id,
        a.kampus_lembaga,
        a.tahun_lulus,
        a.ringkasan_capaian,
        createdBy,
      ],
    );
    inserted += res.rowCount ?? 0;
  }
  return inserted;
}

export async function seedDatabase(db: DbAdapter, uploadDir: string): Promise<void> {
  fs.mkdirSync(uploadDir, { recursive: true });

  const existingUsers = await db.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM users');
  if ((existingUsers.rows[0]?.cnt ?? 0) > 0) {
    await ensureAlumniSeeded(db);
    return;
  }

  const createdPdfPaths: string[] = [];

  try {
    await db.transaction(async (tx) => {
      const roles: Array<{ code: RoleCode; name: string; description: string }> = [
        {
          code: 'ADMIN',
          name: ROLE_LABELS.ADMIN,
          description: 'Mengelola master kategori beasiswa, negara mitra, akun pengguna, dan pembatalan berkas.',
        },
        {
          code: 'VERIFIKATOR',
          name: ROLE_LABELS.VERIFIKATOR,
          description: 'Mencatat usulan nominasi, mengunggah PDF, memeriksa 5 syarat verifikasi, dan menindaklanjuti PIC disposisi.',
        },
        {
          code: 'PIMPINAN',
          name: ROLE_LABELS.PIMPINAN,
          description: 'Menelaah berkas terverifikasi, menerbitkan disposisi PIC, serta mengesahkan atau menolak nominasi.',
        },
        {
          code: 'PESERTA',
          name: ROLE_LABELS.PESERTA,
          description: 'Akun peserta ASN yang mendaftar dan masuk melalui portal peserta SINOBEL.',
        },
      ];

      for (const role of roles) {
        await tx.query(
          `INSERT INTO roles (code, name, description)
           VALUES ($1, $2, $3)
           ON CONFLICT (code) DO NOTHING`,
          [role.code, role.name, role.description],
        );
      }

      const roleRows = await tx.query<{ id: number; code: RoleCode }>('SELECT id, code FROM roles');
      const roleIdByCode = new Map(roleRows.rows.map((r) => [r.code, r.id]));

      const usersData = [
        {
          id: USER_IDS.admin,
          roleCode: 'ADMIN' as const,
          username: 'admin',
          passwordPlain: 'AdminKtln!2026',
          full_name: 'Raden Bagus Pratama',
          nip_petugas: '198001102008011001',
          jabatan: 'Administrator Sistem Biro KTLN',
        },
        {
          id: USER_IDS.verifikator1,
          roleCode: 'VERIFIKATOR' as const,
          username: 'verifikator1',
          passwordPlain: 'VerifKtln!2026',
          full_name: 'Siti Rahmawati',
          nip_petugas: '199104122018012002',
          jabatan: 'Analis Kerja Sama Teknik Luar Negeri',
        },
        {
          id: USER_IDS.verifikator2,
          roleCode: 'VERIFIKATOR' as const,
          username: 'verifikator2',
          passwordPlain: 'VerifKtln!2026',
          full_name: 'Dimas Nugroho',
          nip_petugas: '199307202019031003',
          jabatan: 'Staf Verifikasi Beasiswa Luar Negeri',
        },
        {
          id: USER_IDS.pimpinan,
          roleCode: 'PIMPINAN' as const,
          username: 'pimpinan',
          passwordPlain: 'PimpinanKtln!2026',
          full_name: 'Drs. Hendra Wijaya, M.Si.',
          nip_petugas: '197409052002121004',
          jabatan: 'Kepala Biro KTLN',
        },
      ];

      for (const u of usersData) {
        const roleId = roleIdByCode.get(u.roleCode);
        if (!roleId) {
          throw new Error(`Role ${u.roleCode} not found`);
        }
        await tx.query(
          `INSERT INTO users (id, role_id, username, password_hash, full_name, nip_petugas, jabatan, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
          [
            u.id,
            roleId,
            u.username,
            hashPassword(u.passwordPlain),
            u.full_name,
            u.nip_petugas,
            u.jabatan,
          ],
        );
      }

      const categories = [
        {
          id: KATEGORI_IDS.magisterBilateral,
          kode: 'KAT-MAG-BIL',
          nama: 'Program Beasiswa Magister Bilateral ASN',
          jenis: 'Beasiswa Magister Bilateral',
          kuota: 45,
          deskripsi: 'Beasiswa gelar S2 luar negeri melalui skema kemitraan bilateral antar pemerintah.',
        },
        {
          id: KATEGORI_IDS.doktoralBilateral,
          kode: 'KAT-DOK-BIL',
          nama: 'Program Beasiswa Doktoral Bilateral ASN',
          jenis: 'Beasiswa Doktoral Bilateral',
          kuota: 20,
          deskripsi: 'Beasiswa gelar S3 dan riset lanjutan bagi ASN melalui skema bilateral.',
        },
        {
          id: KATEGORI_IDS.multilateral,
          kode: 'KAT-BEA-MUL',
          nama: 'Program Beasiswa Multilateral Lembaga Internasional',
          jenis: 'Beasiswa Multilateral',
          kuota: 30,
          deskripsi: 'Beasiswa studi luar negeri yang didanai organisasi multilateral seperti PBB, Bank Dunia, dan Uni Eropa.',
        },
        {
          id: KATEGORI_IDS.shortCourse,
          kode: 'KAT-SCT-TEK',
          nama: 'Program Short Course & Pelatihan Teknis Internasional',
          jenis: 'Short Course & Pelatihan Teknis',
          kuota: 60,
          deskripsi: 'Pelatihan teknis jangka pendek dan peningkatan kapasitas spesifik lintas kementerian/lembaga.',
        },
        {
          id: KATEGORI_IDS.fellowship,
          kode: 'KAT-FEL-RIS',
          nama: 'Program Fellowship & Riset Kebijakan Internasional',
          jenis: 'Fellowship & Riset Internasional',
          kuota: 15,
          deskripsi: 'Program fellowship riset terapan dan pertukaran keahlian di lembaga mitra internasional.',
        },
        {
          id: KATEGORI_IDS.kepemimpinan,
          kode: 'KAT-KEP-GLB',
          nama: 'Program Pelatihan Kepemimpinan Global ASN',
          jenis: 'Pelatihan Kepemimpinan Global',
          kuota: 25,
          deskripsi: 'Pelatihan eksekutif dan kepemimpinan strategis bagi pejabat administrator dan pimpinan pratama ASN.',
        },
      ];

      for (const k of categories) {
        await tx.query(
          `INSERT INTO kategori (id, kode_kategori, nama_program, jenis_dokumen, kuota_tahunan, deskripsi, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
          [k.id, k.kode, k.nama, k.jenis, k.kuota, k.deskripsi],
        );
      }

      const countries = [
        {
          id: NEGARA_IDS.jpn,
          kode: 'JPN',
          nama: 'Jepang',
          donor: 'JICA / MEXT',
          skema: 'BILATERAL',
          kawasan: 'Asia Timur',
          sektor: 'Tata Kelola Pemerintahan & Teknologi',
        },
        {
          id: NEGARA_IDS.aus,
          kode: 'AUS',
          nama: 'Australia',
          donor: 'Australia Awards / DFAT',
          skema: 'BILATERAL',
          kawasan: 'Oseania',
          sektor: 'Kebijakan Publik & Ekonomi Pembangunan',
        },
        {
          id: NEGARA_IDS.gbr,
          kode: 'GBR',
          nama: 'Inggris',
          donor: 'Chevening / FCDO',
          skema: 'BILATERAL',
          kawasan: 'Eropa Barat',
          sektor: 'Administrasi Publik & Diplomasi',
        },
        {
          id: NEGARA_IDS.deu,
          kode: 'DEU',
          nama: 'Jerman',
          donor: 'DAAD / BMZ',
          skema: 'BILATERAL',
          kawasan: 'Eropa Barat',
          sektor: 'Energi Terbarukan & Manajemen Industri',
        },
        {
          id: NEGARA_IDS.usa,
          kode: 'USA',
          nama: 'Amerika Serikat',
          donor: 'Fulbright / AMINEF',
          skema: 'BILATERAL',
          kawasan: 'Amerika Utara',
          sektor: 'Transformasi Digital & Hukum Internasional',
        },
        {
          id: NEGARA_IDS.kor,
          kode: 'KOR',
          nama: 'Korea Selatan',
          donor: 'KOICA',
          skema: 'BILATERAL',
          kawasan: 'Asia Timur',
          sektor: 'Pemerintahan Digital & Inovasi Pelayanan',
        },
        {
          id: NEGARA_IDS.eur,
          kode: 'EUR',
          nama: 'Uni Eropa',
          donor: 'Erasmus+ / European Commission',
          skema: 'MULTILATERAL',
          kawasan: 'Lintas Kawasan',
          sektor: 'Keberlanjutan Lingkungan & Tata Kelola',
        },
        {
          id: NEGARA_IDS.wbg,
          kode: 'WBG',
          nama: 'Multilateral Bank Dunia & PBB',
          donor: 'World Bank JJ/WBGSP & UNDP',
          skema: 'MULTILATERAL',
          kawasan: 'Global',
          sektor: 'Perencanaan Pembangunan & Keuangan Publik',
        },
      ];

      for (const c of countries) {
        await tx.query(
          `INSERT INTO negara_mitra (id, kode_negara, nama_negara, lembaga_donor, skema_kemitraan, kawasan_geografis, fokus_sektor, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
          [c.id, c.kode, c.nama, c.donor, c.skema, c.kawasan, c.sektor],
        );
      }

      const nominations: SeedNominasiSpec[] = [
        {
          id: '44444444-4444-4444-8444-444444444401',
          nomor_surat: 'B-101/KTLN/SETNEG/2026',
          tanggal_surat: '2026-02-05',
          tahun_anggaran: 2026,
          perihal: 'Usulan Nominasi Beasiswa Magister Kebijakan Publik Jepang',
          instansi_pengusul: STANDARD_AGENCIES[0],
          nama_peserta: 'Andi Wijaya Kusuma',
          nip_peserta: '199001012020011001',
          jabatan_peserta: 'Analis Kebijakan Ahli Pertama',
          kategori_id: KATEGORI_IDS.magisterBilateral,
          negara_mitra_id: NEGARA_IDS.jpn,
          pdf_original_name: 'nominasi-andi-wijaya.pdf',
          pdf_storage_key: 'seed-nominasi-01.pdf',
          status_alur: 'TERDAFTAR',
          checklist_syarat: ALL_FALSE_CHECKLIST,
          verifikator_id: null,
          catatan_verifikasi_internal: null,
          catatan_revisi_publik: null,
          verified_at: null,
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: null,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator1,
        },
        {
          id: '44444444-4444-4444-8444-444444444402',
          nomor_surat: 'S-204/MK.01/2026',
          tanggal_surat: '2026-02-08',
          tahun_anggaran: 2026,
          perihal: 'Pengajuan Pelatihan Teknis Keuangan Publik KOICA',
          instansi_pengusul: STANDARD_AGENCIES[1],
          nama_peserta: 'Budi Santoso',
          nip_peserta: '199102022020021002',
          jabatan_peserta: 'Analis Anggaran Ahli Muda',
          kategori_id: KATEGORI_IDS.shortCourse,
          negara_mitra_id: NEGARA_IDS.kor,
          pdf_original_name: 'nominasi-budi-santoso.pdf',
          pdf_storage_key: 'seed-nominasi-02.pdf',
          status_alur: 'TERDAFTAR',
          checklist_syarat: ALL_FALSE_CHECKLIST,
          verifikator_id: null,
          catatan_verifikasi_internal: null,
          catatan_revisi_publik: null,
          verified_at: null,
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: null,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator2,
        },
        {
          id: '44444444-4444-4444-8444-444444444403',
          nomor_surat: 'ND-308/KLN/2026',
          tanggal_surat: '2026-02-10',
          tahun_anggaran: 2026,
          perihal: 'Nominasi Fellowship Diplomasi Multilateral Uni Eropa',
          instansi_pengusul: STANDARD_AGENCIES[2],
          nama_peserta: 'Citra Dewi Lestari',
          nip_peserta: '199203032020032003',
          jabatan_peserta: 'Diplomat Ahli Muda',
          kategori_id: KATEGORI_IDS.fellowship,
          negara_mitra_id: NEGARA_IDS.eur,
          pdf_original_name: 'nominasi-citra-dewi.pdf',
          pdf_storage_key: 'seed-nominasi-03.pdf',
          status_alur: 'PERLU_REVISI',
          checklist_syarat: {
            ...ALL_TRUE_CHECKLIST,
            sertifikat_bahasa: false,
          },
          verifikator_id: USER_IDS.verifikator1,
          catatan_verifikasi_internal: 'Sertifikat IELTS kedaluwarsa, perlu unggah ulang lampiran.',
          catatan_revisi_publik: 'Mohon lampirkan sertifikat kemampuan bahasa Inggris yang masih berlaku.',
          verified_at: null,
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: null,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator1,
        },
        {
          id: '44444444-4444-4444-8444-444444444404',
          nomor_surat: '112/D4/KP/2026',
          tanggal_surat: '2026-02-12',
          tahun_anggaran: 2026,
          perihal: 'Usulan Beasiswa Doktoral Sains dan Kebijakan Riset DAAD',
          instansi_pengusul: STANDARD_AGENCIES[3],
          nama_peserta: 'Darmawan Putra',
          nip_peserta: '198804042015041004',
          jabatan_peserta: 'Penelaah Kebijakan Pendidikan Tinggi',
          kategori_id: KATEGORI_IDS.doktoralBilateral,
          negara_mitra_id: NEGARA_IDS.deu,
          pdf_original_name: 'nominasi-darmawan-putra.pdf',
          pdf_storage_key: 'seed-nominasi-04.pdf',
          status_alur: 'PERLU_REVISI',
          checklist_syarat: {
            ...ALL_TRUE_CHECKLIST,
            surat_tugas_belajar: false,
          },
          verifikator_id: USER_IDS.verifikator2,
          catatan_verifikasi_internal: 'Surat izin tugas belajar belum bertanda tangan pejabat berwenang.',
          catatan_revisi_publik: 'Lengkapi surat izin/tugas belajar yang disahkan pejabat kepegawaian instansi.',
          verified_at: null,
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: null,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator2,
        },
        {
          id: '44444444-4444-4444-8444-444444444405',
          nomor_surat: 'KP.03.01/II/415/2026',
          tanggal_surat: '2026-02-15',
          tahun_anggaran: 2026,
          perihal: 'Nominasi Beasiswa Magister Kesehatan Masyarakat Australia Awards',
          instansi_pengusul: STANDARD_AGENCIES[4],
          nama_peserta: 'Eka Sari Puspita',
          nip_peserta: '199305052019052005',
          jabatan_peserta: 'Administrator Kesehatan Ahli Pertama',
          kategori_id: KATEGORI_IDS.magisterBilateral,
          negara_mitra_id: NEGARA_IDS.aus,
          pdf_original_name: 'nominasi-eka-sari.pdf',
          pdf_storage_key: 'seed-nominasi-05.pdf',
          status_alur: 'TERVERIFIKASI',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator1,
          catatan_verifikasi_internal: 'Seluruh 5 syarat administrasi lengkap dan sesuai.',
          catatan_revisi_publik: null,
          verified_at: '2026-02-18T03:00:00Z',
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: null,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator1,
        },
        {
          id: '44444444-4444-4444-8444-444444444406',
          nomor_surat: 'B-512/KOMDIGI/SJ/2026',
          tanggal_surat: '2026-02-18',
          tahun_anggaran: 2026,
          perihal: 'Pengajuan Pelatihan Transformasi Digital Pemerintahan Fulbright',
          instansi_pengusul: STANDARD_AGENCIES[5],
          nama_peserta: 'Fajar Ramadhan',
          nip_peserta: '199406062020061006',
          jabatan_peserta: 'Pranata Komputer Ahli Muda',
          kategori_id: KATEGORI_IDS.shortCourse,
          negara_mitra_id: NEGARA_IDS.usa,
          pdf_original_name: 'nominasi-fajar-ramadhan.pdf',
          pdf_storage_key: 'seed-nominasi-06.pdf',
          status_alur: 'TERVERIFIKASI',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator2,
          catatan_verifikasi_internal: 'Dokumen terverifikasi lengkap, siap diajukan ke Pimpinan.',
          catatan_revisi_publik: null,
          verified_at: '2026-02-20T04:15:00Z',
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: null,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator2,
        },
        {
          id: '44444444-4444-4444-8444-444444444407',
          nomor_surat: 'B-618/SES/KP/2026',
          tanggal_surat: '2026-02-21',
          tahun_anggaran: 2026,
          perihal: 'Usulan Beasiswa Multilateral Perencanaan Pembangunan World Bank',
          instansi_pengusul: STANDARD_AGENCIES[6],
          nama_peserta: 'Gita Purnama',
          nip_peserta: '199007072018072007',
          jabatan_peserta: 'Perencana Ahli Muda',
          kategori_id: KATEGORI_IDS.multilateral,
          negara_mitra_id: NEGARA_IDS.wbg,
          pdf_original_name: 'nominasi-gita-purnama.pdf',
          pdf_storage_key: 'seed-nominasi-07.pdf',
          status_alur: 'DISPOSISI_BARU',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator1,
          catatan_verifikasi_internal: 'Berkas lengkap, LoA World Bank terlampir.',
          catatan_revisi_publik: null,
          verified_at: '2026-02-23T02:30:00Z',
          disposisi_status: 'BARU',
          pic_user_id: USER_IDS.verifikator1,
          instruksi_disposisi: 'Siapkan nota dinas penerusan rekomendasi beasiswa multilateral.',
          pimpinan_id: USER_IDS.pimpinan,
          disposed_at: '2026-02-24T06:00:00Z',
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator1,
        },
        {
          id: '44444444-4444-4444-8444-444444444408',
          nomor_surat: '702/B-KP.04/SD/K/2026',
          tanggal_surat: '2026-02-23',
          tahun_anggaran: 2026,
          perihal: 'Nominasi Pelatihan Kepemimpinan Global Manajemen Talenta ASN',
          instansi_pengusul: STANDARD_AGENCIES[10],
          nama_peserta: 'Hadi Pranoto',
          nip_peserta: '198608082012081008',
          jabatan_peserta: 'Analis SDM Aparatur Ahli Madya',
          kategori_id: KATEGORI_IDS.kepemimpinan,
          negara_mitra_id: NEGARA_IDS.gbr,
          pdf_original_name: 'nominasi-hadi-pranoto.pdf',
          pdf_storage_key: 'seed-nominasi-08.pdf',
          status_alur: 'DISPOSISI_BARU',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator2,
          catatan_verifikasi_internal: 'Verifikasi selesai tanpa catatan.',
          catatan_revisi_publik: null,
          verified_at: '2026-02-25T05:00:00Z',
          disposisi_status: 'BARU',
          pic_user_id: USER_IDS.verifikator2,
          instruksi_disposisi: 'Konfirmasi jadwal keberangkatan dengan pihak donor Chevening.',
          pimpinan_id: USER_IDS.pimpinan,
          disposed_at: '2026-02-26T07:10:00Z',
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator2,
        },
        {
          id: '44444444-4444-4444-8444-444444444409',
          nomor_surat: '815/S.1/PDP.07/2026',
          tanggal_surat: '2026-02-26',
          tahun_anggaran: 2026,
          perihal: 'Usulan Pelatihan Kepemimpinan Global Eksekutif ASN',
          instansi_pengusul: STANDARD_AGENCIES[11],
          nama_peserta: 'Indah Permatasari',
          nip_peserta: '198709092014092009',
          jabatan_peserta: 'Widyaiswara Ahli Madya',
          kategori_id: KATEGORI_IDS.kepemimpinan,
          negara_mitra_id: NEGARA_IDS.jpn,
          pdf_original_name: 'nominasi-indah-permatasari.pdf',
          pdf_storage_key: 'seed-nominasi-09.pdf',
          status_alur: 'DISPOSISI_DIPROSES',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator1,
          catatan_verifikasi_internal: 'Dokumen lengkap.',
          catatan_revisi_publik: null,
          verified_at: '2026-02-27T04:00:00Z',
          disposisi_status: 'DIPROSES',
          pic_user_id: USER_IDS.verifikator1,
          instruksi_disposisi: 'Finalisasi draf surat persetujuan Setneg RI.',
          pimpinan_id: USER_IDS.pimpinan,
          disposed_at: '2026-02-28T03:00:00Z',
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator1,
        },
        {
          id: '44444444-4444-4444-8444-444444444410',
          nomor_surat: 'B-904/II.2/KP/2026',
          tanggal_surat: '2026-02-27',
          tahun_anggaran: 2026,
          perihal: 'Nominasi Fellowship Riset Energi Terbarukan Jerman',
          instansi_pengusul: STANDARD_AGENCIES[12],
          nama_peserta: 'Joko Prasetyo',
          nip_peserta: '198910102016101010',
          jabatan_peserta: 'Peneliti Ahli Muda',
          kategori_id: KATEGORI_IDS.fellowship,
          negara_mitra_id: NEGARA_IDS.deu,
          pdf_original_name: 'nominasi-joko-prasetyo.pdf',
          pdf_storage_key: 'seed-nominasi-10.pdf',
          status_alur: 'DISPOSISI_DIPROSES',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator2,
          catatan_verifikasi_internal: 'Draf telaah selesai disiapkan untuk pengesahan Pimpinan.',
          catatan_revisi_publik: null,
          verified_at: '2026-03-01T02:00:00Z',
          disposisi_status: 'SELESAI',
          pic_user_id: USER_IDS.verifikator2,
          instruksi_disposisi: 'Siapkan lembar pengesahan akhir Tahap 04.',
          pimpinan_id: USER_IDS.pimpinan,
          disposed_at: '2026-03-01T08:00:00Z',
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator2,
        },
        {
          id: '44444444-4444-4444-8444-444444444411',
          nomor_surat: '1024/-082.74/2026',
          tanggal_surat: '2026-01-20',
          tahun_anggaran: 2026,
          perihal: 'Pengesahan Nominasi Beasiswa Magister Manajemen Perkotaan Australia',
          instansi_pengusul: STANDARD_AGENCIES[14],
          nama_peserta: 'Kartika Sari',
          nip_peserta: '199211112018112011',
          jabatan_peserta: 'Perencana Tata Ruang Ahli Pertama',
          kategori_id: KATEGORI_IDS.magisterBilateral,
          negara_mitra_id: NEGARA_IDS.aus,
          pdf_original_name: 'nominasi-kartika-sari.pdf',
          pdf_storage_key: 'seed-nominasi-11.pdf',
          status_alur: 'DISAHKAN',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator1,
          catatan_verifikasi_internal: 'Memenuhi seluruh persyaratan.',
          catatan_revisi_publik: null,
          verified_at: '2026-01-24T04:00:00Z',
          disposisi_status: 'SELESAI',
          pic_user_id: USER_IDS.verifikator1,
          instruksi_disposisi: 'Terbitkan pengesahan lokal untuk surat rekomendasi.',
          pimpinan_id: USER_IDS.pimpinan,
          disposed_at: '2026-01-26T05:00:00Z',
          pengesahan_nomor: 'BSRE-SIM-2026-000001',
          pengesahan_mode: ENDORSEMENT_MODE_SIMULATION,
          endorsed_at: '2026-01-28T06:30:00Z',
          alasan_terminal: null,
          terminal_from_status: null,
          created_by: USER_IDS.verifikator1,
        },
        {
          id: '44444444-4444-4444-8444-444444444412',
          nomor_surat: '893.3/1180-BKD/2026',
          tanggal_surat: '2026-01-25',
          tahun_anggaran: 2026,
          perihal: 'Usulan Short Course Tata Kelola Daerah Korea Selatan',
          instansi_pengusul: STANDARD_AGENCIES[15],
          nama_peserta: 'Lukas Hendrawan',
          nip_peserta: '199112122019121012',
          jabatan_peserta: 'Analis Pemerintahan Daerah',
          kategori_id: KATEGORI_IDS.shortCourse,
          negara_mitra_id: NEGARA_IDS.kor,
          pdf_original_name: 'nominasi-lukas-hendrawan.pdf',
          pdf_storage_key: 'seed-nominasi-12.pdf',
          status_alur: 'DITOLAK',
          checklist_syarat: ALL_TRUE_CHECKLIST,
          verifikator_id: USER_IDS.verifikator2,
          catatan_verifikasi_internal: 'Diteruskan ke Pimpinan untuk peninjauan kuota.',
          catatan_revisi_publik: null,
          verified_at: '2026-01-29T03:00:00Z',
          disposisi_status: 'BELUM',
          pic_user_id: null,
          instruksi_disposisi: null,
          pimpinan_id: USER_IDS.pimpinan,
          disposed_at: null,
          pengesahan_nomor: null,
          pengesahan_mode: null,
          endorsed_at: null,
          alasan_terminal: 'Kuota prioritas program pelatihan teknis instansi daerah untuk periode berjalan telah terpenuhi.',
          terminal_from_status: 'TERVERIFIKASI',
          created_by: USER_IDS.verifikator2,
        },
      ];

      for (const n of nominations) {
        const pdfBuf = buildMinimalPdfBuffer(`${n.nomor_surat} - ${n.nama_peserta}`);
        const pdfSha256 = createHash('sha256').update(pdfBuf).digest('hex');
        const pdfPath = path.join(uploadDir, n.pdf_storage_key);
        fs.writeFileSync(pdfPath, pdfBuf);
        createdPdfPaths.push(pdfPath);

        const endorsementDigest =
          n.status_alur === 'DISAHKAN'
            ? createHash('sha256')
                .update(
                  `${n.id}|${n.nomor_surat}|${pdfSha256}|${USER_IDS.pimpinan}|${n.endorsed_at}`,
                )
                .digest('hex')
            : null;

        await tx.query(
          `INSERT INTO nominasi (
             id, nomor_surat, nomor_surat_norm, tanggal_surat, tahun_anggaran,
             perihal, instansi_pengusul, nama_peserta, nip_peserta, jabatan_peserta,
             kategori_id, negara_mitra_id, pdf_original_name, pdf_storage_key,
             pdf_size_bytes, pdf_sha256, pdf_version, status_alur, checklist_syarat,
             verifikator_id, catatan_verifikasi_internal, catatan_revisi_publik, verified_at,
             disposisi_status, pic_user_id, instruksi_disposisi, pimpinan_id, disposed_at,
             pengesahan_nomor, pengesahan_digest_sha256, pengesahan_mode, endorsed_at,
             alasan_terminal, terminal_from_status, created_by
           ) VALUES (
             $1, $2, $3, $4::date, $5,
             $6, $7, $8, $9, $10,
             $11, $12, $13, $14,
             $15, $16, 1, $17, $18::jsonb,
             $19, $20, $21, $22::timestamptz,
             $23, $24, $25, $26, $27::timestamptz,
             $28, $29, $30, $31::timestamptz,
             $32, $33, $34
           )`,
          [
            n.id,
            n.nomor_surat,
            normalizeNomorSurat(n.nomor_surat),
            n.tanggal_surat,
            n.tahun_anggaran,
            n.perihal,
            n.instansi_pengusul,
            n.nama_peserta,
            n.nip_peserta,
            n.jabatan_peserta,
            n.kategori_id,
            n.negara_mitra_id,
            n.pdf_original_name,
            n.pdf_storage_key,
            pdfBuf.length,
            pdfSha256,
            n.status_alur,
            JSON.stringify(n.checklist_syarat),
            n.verifikator_id,
            n.catatan_verifikasi_internal,
            n.catatan_revisi_publik,
            n.verified_at,
            n.disposisi_status,
            n.pic_user_id,
            n.instruksi_disposisi,
            n.pimpinan_id,
            n.disposed_at,
            n.pengesahan_nomor,
            endorsementDigest,
            n.pengesahan_mode,
            n.endorsed_at,
            n.alasan_terminal,
            n.terminal_from_status,
            n.created_by,
          ],
        );
      }

      for (const a of ALUMNI_SEED) {
        await tx.query(
          `INSERT INTO alumni (
             id, nama_lengkap, instansi, kategori_id, negara_mitra_id,
             kampus_lembaga, tahun_lulus, ringkasan_capaian, tampil_publik, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, $9)
           ON CONFLICT (id) DO NOTHING`,
          [
            a.id,
            a.nama_lengkap,
            a.instansi,
            a.kategori_id,
            a.negara_mitra_id,
            a.kampus_lembaga,
            a.tahun_lulus,
            a.ringkasan_capaian,
            USER_IDS.admin,
          ],
        );
      }

      await recordAuditLog(tx, {
        actorId: USER_IDS.admin,
        actorRole: 'ADMIN',
        action: 'SYSTEM_SEEDED',
        entityType: 'system',
        entityId: 'seed-initial',
        summary: 'Inisialisasi data master dan 12 nominasi simulasi SINOBEL.',
        details: {
          roles: 4,
          users: 4,
          kategori: 6,
          negara_mitra: 8,
          nominasi: 12,
          alumni: 4,
        },
      });

      await recordAuditLog(tx, {
        actorId: USER_IDS.verifikator1,
        actorRole: 'VERIFIKATOR',
        action: 'NOMINASI_VERIFIED',
        entityType: 'nominasi',
        entityId: '44444444-4444-4444-8444-444444444405',
        summary: 'Verifikasi 5 syarat administrasi selesai untuk KP.03.01/II/415/2026.',
        details: { status_alur: 'TERVERIFIKASI' },
      });

      await recordAuditLog(tx, {
        actorId: USER_IDS.pimpinan,
        actorRole: 'PIMPINAN',
        action: 'ENDORSEMENT_ISSUED',
        entityType: 'nominasi',
        entityId: '44444444-4444-4444-8444-444444444411',
        summary: 'Pengesahan lokal BSRE-SIM-2026-000001 diterbitkan (OFFLINE_SIMULATION).',
        details: {
          pengesahan_nomor: 'BSRE-SIM-2026-000001',
          mode: ENDORSEMENT_MODE_SIMULATION,
        },
      });
    });
  } catch (err) {
    for (const filePath of createdPdfPaths) {
      fs.rmSync(filePath, { force: true });
    }
    throw err;
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  (async () => {
    const config = loadConfig();
    const db = await createDbAdapter(config);
    try {
      await seedDatabase(db, config.uploadDir);
      console.log(`[db:seed] driver=${db.driver} seeded successfully`);
    } finally {
      await db.close();
    }
  })().catch((err) => {
    console.error('[db:seed] Failed:', err);
    process.exit(1);
  });
}
