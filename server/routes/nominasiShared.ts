import { z } from 'zod';
import { CHECKLIST_KEYS, DISPOSISI_STATUS, STATUS_ALUR } from '../../shared/constants';
import { maskNipOfficer } from '../../shared/privacy';
import type {
  ChecklistSyarat,
  DisposisiStatus,
  NominasiDTO,
  ScholarshipCategoryType,
  StatusAlur,
} from '../../shared/types';

export const ALL_FALSE_CHECKLIST: ChecklistSyarat = {
  surat_pengantar_kl: false,
  sk_nip_asn: false,
  loa_undangan_donor: false,
  sertifikat_bahasa: false,
  surat_tugas_belajar: false,
};

export const uuidParamSchema = z.object({
  id: z.string().uuid('ID nominasi tidak valid.'),
});

export const nipPesertaSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{18}$/, 'NIP peserta harus tepat 18 digit angka.');

export const tanggalSuratSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Tanggal surat harus berformat YYYY-MM-DD.')
  .refine((val) => {
    const [year, month, day] = val.split('-').map(Number);
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    return (
      utcDate.getUTCFullYear() === year &&
      utcDate.getUTCMonth() === month - 1 &&
      utcDate.getUTCDate() === day
    );
  }, 'Tanggal surat tidak valid.');

export const confirmSoftDuplicateSchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .optional()
  .transform((v) => v === true || v === 'true');

export const nominasiFilterSchema = z.object({
  q: z.string().trim().max(150).optional(),
  status_alur: z.enum(STATUS_ALUR).optional(),
  disposisi_status: z.enum(DISPOSISI_STATUS).optional(),
  kategori_id: z.string().uuid('ID kategori tidak valid.').optional(),
  negara_mitra_id: z.string().uuid('ID negara mitra tidak valid.').optional(),
  tahun_anggaran: z.coerce.number().int().min(2020).max(2100).optional(),
  instansi_pengusul: z.string().trim().max(180).optional(),
  instansi: z.string().trim().max(180).optional(),
});

export const listQuerySchema = nominasiFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(10),
});

export const verifyNominasiSchema = z.object({
  row_version: z.coerce
    .number({ invalid_type_error: 'Versi baris wajib disertakan.' })
    .int('Versi baris tidak valid.')
    .min(1, 'Versi baris tidak valid.'),
  target_status: z.enum(['PERLU_REVISI', 'TERVERIFIKASI']).optional(),
  action: z.enum(['PERLU_REVISI', 'TERVERIFIKASI']).optional(),
  checklist_syarat: z
    .object({
      surat_pengantar_kl: z.boolean().optional(),
      sk_nip_asn: z.boolean().optional(),
      loa_undangan_donor: z.boolean().optional(),
      sertifikat_bahasa: z.boolean().optional(),
      surat_tugas_belajar: z.boolean().optional(),
    })
    .strict()
    .optional(),
  catatan_revisi_publik: z.string().trim().max(2000).nullable().optional(),
  catatan_verifikasi_internal: z.string().trim().max(2000).nullable().optional(),
});

export const disposeNominasiSchema = z.object({
  row_version: z.coerce
    .number({ invalid_type_error: 'Versi baris wajib disertakan.' })
    .int('Versi baris tidak valid.')
    .min(1, 'Versi baris tidak valid.'),
  action: z
    .enum([
      'ASSIGN_PIC',
      'START_PROCESS',
      'COMPLETE_DISPOSITION',
      'PROGRESS',
      'RETURN_TO_REVISION',
      'DITOLAK',
    ])
    .optional(),
  target_status: z
    .enum(['DISPOSISI_BARU', 'DISPOSISI_DIPROSES', 'PERLU_REVISI', 'DITOLAK'])
    .optional(),
  disposisi_status: z.enum(['BARU', 'DIPROSES', 'SELESAI']).optional(),
  pic_user_id: z.string().uuid('ID PIC tidak valid.').nullable().optional(),
  instruksi_disposisi: z.string().trim().max(2000).nullable().optional(),
  catatan_revisi_publik: z.string().trim().max(2000).nullable().optional(),
  alasan_terminal: z.string().trim().max(2000).nullable().optional(),
});

export const endorseNominasiSchema = z.object({
  row_version: z.coerce
    .number({ invalid_type_error: 'Versi baris wajib disertakan.' })
    .int('Versi baris tidak valid.')
    .min(1, 'Versi baris tidak valid.'),
  password: z.string().min(1, 'Kata sandi konfirmasi Pimpinan wajib diisi.'),
});

export const checkDuplicateSchema = z.object({
  nomor_surat: z.string().trim().max(120).optional(),
  nip_peserta: nipPesertaSchema.optional(),
  kategori_id: z.string().uuid('ID kategori tidak valid.').optional(),
  tahun_anggaran: z.coerce.number().int().min(2020).max(2100).optional(),
  nama_peserta: z.string().trim().max(150).optional(),
  instansi_pengusul: z.string().trim().max(180).optional(),
  exclude_id: z.string().uuid('ID nominasi tidak valid.').optional(),
});

export const createNominasiSchema = z.object({
  nomor_surat: z.string().trim().min(1, 'Nomor surat wajib diisi.').max(120),
  tanggal_surat: tanggalSuratSchema,
  tahun_anggaran: z.coerce
    .number({ invalid_type_error: 'Tahun anggaran harus berupa angka.' })
    .int('Tahun anggaran harus bilangan bulat.')
    .min(2020, 'Tahun anggaran minimal 2020.')
    .max(2100, 'Tahun anggaran maksimal 2100.'),
  perihal: z.string().trim().min(1, 'Perihal surat wajib diisi.').max(255),
  instansi_pengusul: z.string().trim().min(1, 'Instansi pengusul wajib diisi.').max(180),
  nama_peserta: z.string().trim().min(1, 'Nama peserta wajib diisi.').max(150),
  nip_peserta: nipPesertaSchema,
  jabatan_peserta: z.string().trim().min(1, 'Jabatan peserta wajib diisi.').max(150),
  kategori_id: z.string().uuid('Kategori beasiswa tidak valid.'),
  negara_mitra_id: z.string().uuid('Negara mitra tidak valid.'),
  data_tambahan_json: z.string().max(4000).optional(),
  confirm_soft_duplicate: confirmSoftDuplicateSchema,
});

export const updateNominasiSchema = z.object({
  row_version: z.coerce
    .number({ invalid_type_error: 'Versi baris wajib disertakan.' })
    .int('Versi baris tidak valid.')
    .min(1, 'Versi baris tidak valid.'),
  nomor_surat: z.string().trim().min(1, 'Nomor surat tidak boleh kosong.').max(120).optional(),
  tanggal_surat: tanggalSuratSchema.optional(),
  tahun_anggaran: z.coerce
    .number({ invalid_type_error: 'Tahun anggaran harus berupa angka.' })
    .int('Tahun anggaran harus bilangan bulat.')
    .min(2020)
    .max(2100)
    .optional(),
  perihal: z.string().trim().min(1, 'Perihal tidak boleh kosong.').max(255).optional(),
  instansi_pengusul: z
    .string()
    .trim()
    .min(1, 'Instansi pengusul tidak boleh kosong.')
    .max(180)
    .optional(),
  nama_peserta: z.string().trim().min(1, 'Nama peserta tidak boleh kosong.').max(150).optional(),
  nip_peserta: nipPesertaSchema.optional(),
  jabatan_peserta: z
    .string()
    .trim()
    .min(1, 'Jabatan peserta tidak boleh kosong.')
    .max(150)
    .optional(),
  kategori_id: z.string().uuid('Kategori beasiswa tidak valid.').optional(),
  negara_mitra_id: z.string().uuid('Negara mitra tidak valid.').optional(),
  data_tambahan_json: z.string().max(4000).optional(),
  confirm_soft_duplicate: confirmSoftDuplicateSchema,
});

export const deleteNominasiSchema = z.object({
  alasan: z.string().trim().min(1).max(500).optional(),
});

export interface NominasiRow {
  id: string;
  nomor_surat: string;
  nomor_surat_norm: string;
  tanggal_surat: string;
  tahun_anggaran: number;
  perihal: string;
  instansi_pengusul: string;
  nama_peserta: string;
  nip_peserta: string;
  jabatan_peserta: string;
  kategori_id: string;
  kategori_kode: string;
  kategori_nama: string;
  kategori_jenis: ScholarshipCategoryType;
  negara_mitra_id: string;
  negara_kode: string;
  negara_nama: string;
  lembaga_donor: string;
  pdf_original_name: string;
  pdf_storage_key: string;
  pdf_size_bytes: number;
  pdf_sha256: string;
  pdf_version: number;
  status_alur: StatusAlur;
  checklist_syarat: Partial<ChecklistSyarat> | null;
  verifikator_id: string | null;
  verifikator_name: string | null;
  catatan_verifikasi_internal: string | null;
  catatan_revisi_publik: string | null;
  verified_at: Date | string | null;
  disposisi_status: DisposisiStatus;
  pic_user_id: string | null;
  pic_name: string | null;
  instruksi_disposisi: string | null;
  pimpinan_id: string | null;
  pimpinan_name: string | null;
  disposed_at: Date | string | null;
  pengesahan_nomor: string | null;
  pengesahan_digest_sha256: string | null;
  pengesahan_mode: string | null;
  endorsed_at: Date | string | null;
  alasan_terminal: string | null;
  terminal_from_status: StatusAlur | null;
  peserta_user_id: string | null;
  data_tambahan_json: Record<string, string> | string | null;
  created_by: string;
  row_version: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface HardConflictMatch {
  code: 'DUPLICATE_SURAT_NIP' | 'DUPLICATE_NIP_PROGRAM_YEAR';
  message: string;
  existing_id: string;
  nomor_surat: string;
}

export interface SoftDuplicateMatchDTO {
  id: string;
  nomor_surat: string;
  nama_peserta: string;
  nip_peserta_masked: string;
  instansi_pengusul: string;
  tahun_anggaran: number;
  status_alur: StatusAlur;
  kategori_nama: string;
}

export class Mov3DuplicateError extends Error {
  readonly code: 'DUPLICATE_SURAT_NIP' | 'DUPLICATE_NIP_PROGRAM_YEAR';
  readonly existingId: string;
  readonly existingNomorSurat: string;

  constructor(
    code: 'DUPLICATE_SURAT_NIP' | 'DUPLICATE_NIP_PROGRAM_YEAR',
    message: string,
    existingId: string,
    existingNomorSurat: string,
  ) {
    super(message);
    this.name = 'Mov3DuplicateError';
    this.code = code;
    this.existingId = existingId;
    this.existingNomorSurat = existingNomorSurat;
  }
}

export function normalizeDataTambahan(raw: unknown): Record<string, string> {
  if (!raw) return {};
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (
      k.length > 0 &&
      k.length <= 64 &&
      (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    ) {
      const str = String(v).trim();
      if (str) {
        result[k] = str.slice(0, 500);
      }
    }
  }
  return result;
}

export function toIsoOrNull(value: Date | string | null): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

export function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export function normalizeChecklist(
  raw: Partial<ChecklistSyarat> | null | undefined,
): ChecklistSyarat {
  const result = { ...ALL_FALSE_CHECKLIST };
  if (raw) {
    for (const key of CHECKLIST_KEYS) {
      result[key] = Boolean(raw[key]);
    }
  }
  return result;
}

export function mapNominasiRow(row: NominasiRow, includeRawNip: boolean): NominasiDTO {
  return {
    id: row.id,
    nomor_surat: row.nomor_surat,
    nomor_surat_norm: row.nomor_surat_norm,
    tanggal_surat: row.tanggal_surat,
    tahun_anggaran: Number(row.tahun_anggaran),
    perihal: row.perihal,
    instansi_pengusul: row.instansi_pengusul,
    nama_peserta: row.nama_peserta,
    nip_peserta_masked: maskNipOfficer(row.nip_peserta),
    ...(includeRawNip ? { nip_peserta: row.nip_peserta } : {}),
    jabatan_peserta: row.jabatan_peserta,
    kategori_id: row.kategori_id,
    kategori_kode: row.kategori_kode,
    kategori_nama: row.kategori_nama,
    kategori_jenis: row.kategori_jenis,
    negara_mitra_id: row.negara_mitra_id,
    negara_kode: row.negara_kode,
    negara_nama: row.negara_nama,
    lembaga_donor: row.lembaga_donor,
    pdf_original_name: row.pdf_original_name,
    pdf_size_bytes: Number(row.pdf_size_bytes),
    pdf_sha256: row.pdf_sha256,
    pdf_version: Number(row.pdf_version),
    status_alur: row.status_alur,
    checklist_syarat: normalizeChecklist(row.checklist_syarat),
    verifikator_id: row.verifikator_id,
    verifikator_name: row.verifikator_name,
    catatan_verifikasi_internal: row.catatan_verifikasi_internal,
    catatan_revisi_publik: row.catatan_revisi_publik,
    verified_at: toIsoOrNull(row.verified_at),
    disposisi_status: row.disposisi_status,
    pic_user_id: row.pic_user_id,
    pic_name: row.pic_name,
    instruksi_disposisi: row.instruksi_disposisi,
    pimpinan_id: row.pimpinan_id,
    pimpinan_name: row.pimpinan_name,
    disposed_at: toIsoOrNull(row.disposed_at),
    pengesahan_nomor: row.pengesahan_nomor,
    pengesahan_digest_sha256: row.pengesahan_digest_sha256,
    pengesahan_mode: row.pengesahan_mode,
    endorsed_at: toIsoOrNull(row.endorsed_at),
    alasan_terminal: row.alasan_terminal,
    terminal_from_status: row.terminal_from_status,
    peserta_user_id: row.peserta_user_id,
    data_tambahan_json: normalizeDataTambahan(row.data_tambahan_json),
    created_by: row.created_by,
    row_version: Number(row.row_version),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
}

export const NOMINASI_SELECT_SQL = `
  SELECT
    n.id,
    n.nomor_surat,
    n.nomor_surat_norm,
    TO_CHAR(n.tanggal_surat, 'YYYY-MM-DD') AS tanggal_surat,
    n.tahun_anggaran,
    n.perihal,
    n.instansi_pengusul,
    n.nama_peserta,
    n.nip_peserta,
    n.jabatan_peserta,
    n.kategori_id,
    k.kode_kategori AS kategori_kode,
    k.nama_program AS kategori_nama,
    k.jenis_dokumen AS kategori_jenis,
    n.negara_mitra_id,
    nm.kode_negara AS negara_kode,
    nm.nama_negara AS negara_nama,
    nm.lembaga_donor AS lembaga_donor,
    n.pdf_original_name,
    n.pdf_storage_key,
    n.pdf_size_bytes,
    n.pdf_sha256,
    n.pdf_version,
    n.status_alur,
    n.checklist_syarat,
    n.verifikator_id,
    uv.full_name AS verifikator_name,
    n.catatan_verifikasi_internal,
    n.catatan_revisi_publik,
    n.verified_at,
    n.disposisi_status,
    n.pic_user_id,
    upic.full_name AS pic_name,
    n.instruksi_disposisi,
    n.pimpinan_id,
    upimp.full_name AS pimpinan_name,
    n.disposed_at,
    n.pengesahan_nomor,
    n.pengesahan_digest_sha256,
    n.pengesahan_mode,
    n.endorsed_at,
    n.alasan_terminal,
    n.terminal_from_status,
    n.peserta_user_id,
    n.data_tambahan_json,
    n.created_by,
    n.row_version,
    n.created_at,
    n.updated_at
  FROM nominasi n
  INNER JOIN kategori k ON k.id = n.kategori_id
  INNER JOIN negara_mitra nm ON nm.id = n.negara_mitra_id
  LEFT JOIN users uv ON uv.id = n.verifikator_id
  LEFT JOIN users upic ON upic.id = n.pic_user_id
  LEFT JOIN users upimp ON upimp.id = n.pimpinan_id
`;
