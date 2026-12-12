import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import {
  CHECKLIST_KEYS,
  DISPOSISI_STATUS,
  STATUS_ALUR,
} from '../../shared/constants';
import { canTransition } from '../../shared/fsm';
import { maskNipOfficer, normalizeNomorSurat } from '../../shared/privacy';
import type {
  AgencySummaryItem,
  ChecklistSyarat,
  DisposisiStatus,
  NominasiDTO,
  ScholarshipCategoryType,
  StatusAlur,
} from '../../shared/types';
import type { AppConfig } from '../config';
import type { DbAdapter, DbExecutor } from '../db/adapter';
import { requireAuth, requireRole } from '../middleware/auth';
import { AppError, asyncHandler, recordQueryTimingHeader } from '../middleware/security';
import { recordAuditLog } from '../services/audit';
import { buildAgencyCsv } from '../services/csvExport';
import { EndorsementService } from '../services/endorsement';
import { verifyPassword } from '../services/password';
import {
  createPdfUploadMiddleware,
  deletePdfByKeyQuietly,
  deletePdfFileQuietly,
  inspectAndValidatePdf,
  resolveSafePdfPath,
  type StoredPdfMetadata,
} from '../services/pdfStorage';

const ALL_FALSE_CHECKLIST: ChecklistSyarat = {
  surat_pengantar_kl: false,
  sk_nip_asn: false,
  loa_undangan_donor: false,
  sertifikat_bahasa: false,
  surat_tugas_belajar: false,
};

const uuidParamSchema = z.object({
  id: z.string().uuid('ID nominasi tidak valid.'),
});

const nipPesertaSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{18}$/, 'NIP peserta harus tepat 18 digit angka.');

const tanggalSuratSchema = z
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

const confirmSoftDuplicateSchema = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .optional()
  .transform((v) => v === true || v === 'true');

const nominasiFilterSchema = z.object({
  q: z.string().trim().max(150).optional(),
  status_alur: z.enum(STATUS_ALUR).optional(),
  disposisi_status: z.enum(DISPOSISI_STATUS).optional(),
  kategori_id: z.string().uuid('ID kategori tidak valid.').optional(),
  negara_mitra_id: z.string().uuid('ID negara mitra tidak valid.').optional(),
  tahun_anggaran: z.coerce.number().int().min(2020).max(2100).optional(),
  instansi_pengusul: z.string().trim().max(180).optional(),
  instansi: z.string().trim().max(180).optional(),
});

const listQuerySchema = nominasiFilterSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(500).default(10),
});

const verifyNominasiSchema = z.object({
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

const disposeNominasiSchema = z.object({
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

const endorseNominasiSchema = z.object({
  row_version: z.coerce
    .number({ invalid_type_error: 'Versi baris wajib disertakan.' })
    .int('Versi baris tidak valid.')
    .min(1, 'Versi baris tidak valid.'),
  password: z.string().min(1, 'Kata sandi konfirmasi Pimpinan wajib diisi.'),
});

const checkDuplicateSchema = z.object({
  nomor_surat: z.string().trim().max(120).optional(),
  nip_peserta: nipPesertaSchema.optional(),
  kategori_id: z.string().uuid('ID kategori tidak valid.').optional(),
  tahun_anggaran: z.coerce.number().int().min(2020).max(2100).optional(),
  nama_peserta: z.string().trim().max(150).optional(),
  instansi_pengusul: z.string().trim().max(180).optional(),
  exclude_id: z.string().uuid('ID nominasi tidak valid.').optional(),
});

const createNominasiSchema = z.object({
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
  confirm_soft_duplicate: confirmSoftDuplicateSchema,
});

const updateNominasiSchema = z.object({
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
  confirm_soft_duplicate: confirmSoftDuplicateSchema,
});

const deleteNominasiSchema = z.object({
  alasan: z.string().trim().min(1).max(500).optional(),
});

interface NominasiRow {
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
  created_by: string;
  row_version: number;
  created_at: Date | string;
  updated_at: Date | string;
}

interface HardConflictMatch {
  code: 'DUPLICATE_SURAT_NIP' | 'DUPLICATE_NIP_PROGRAM_YEAR';
  message: string;
  existing_id: string;
  nomor_surat: string;
}

interface SoftDuplicateMatchDTO {
  id: string;
  nomor_surat: string;
  nama_peserta: string;
  nip_peserta_masked: string;
  instansi_pengusul: string;
  tahun_anggaran: number;
  status_alur: StatusAlur;
  kategori_nama: string;
}

class Mov3DuplicateError extends Error {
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

function toIsoOrNull(value: Date | string | null): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function normalizeChecklist(raw: Partial<ChecklistSyarat> | null | undefined): ChecklistSyarat {
  const result = { ...ALL_FALSE_CHECKLIST };
  if (raw) {
    for (const key of CHECKLIST_KEYS) {
      result[key] = Boolean(raw[key]);
    }
  }
  return result;
}

function mapNominasiRow(row: NominasiRow, includeRawNip: boolean): NominasiDTO {
  const dto: NominasiDTO = {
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
    created_by: row.created_by,
    row_version: Number(row.row_version),
    created_at: toIsoString(row.created_at),
    updated_at: toIsoString(row.updated_at),
  };
  return dto;
}

const NOMINASI_SELECT_SQL = `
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

async function fetchNominasiRowById(
  executor: DbExecutor,
  id: string,
  includeDeleted = false,
): Promise<NominasiRow | null> {
  const deletedClause = includeDeleted ? '' : 'AND n.deleted_at IS NULL';
  const res = await executor.query<NominasiRow>(
    `${NOMINASI_SELECT_SQL} WHERE n.id = $1 ${deletedClause} LIMIT 1`,
    [id],
  );
  return res.rows[0] ?? null;
}

async function detectHardConflict(
  executor: DbExecutor,
  params: {
    nomorSuratNorm?: string;
    nipPeserta?: string;
    kategoriId?: string;
    tahunAnggaran?: number;
    excludeId?: string;
  },
): Promise<HardConflictMatch | null> {
  const excludeId = params.excludeId ?? null;

  if (params.nomorSuratNorm && params.nipPeserta) {
    const suratNipRes = await executor.query<{ id: string; nomor_surat: string }>(
      `SELECT id, nomor_surat
       FROM nominasi
       WHERE deleted_at IS NULL
         AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN')
         AND nomor_surat_norm = $1
         AND nip_peserta = $2
         AND ($3::uuid IS NULL OR id <> $3)
       LIMIT 1`,
      [params.nomorSuratNorm, params.nipPeserta, excludeId],
    );

    const existing = suratNipRes.rows[0];
    if (existing) {
      return {
        code: 'DUPLICATE_SURAT_NIP',
        message:
          'Nominasi ditolak (MOV-3): kombinasi Nomor Surat Pengantar dan NIP peserta sudah terdaftar aktif.',
        existing_id: existing.id,
        nomor_surat: existing.nomor_surat,
      };
    }
  }

  if (params.nipPeserta && params.kategoriId && params.tahunAnggaran !== undefined) {
    const nipKatTahunRes = await executor.query<{ id: string; nomor_surat: string }>(
      `SELECT id, nomor_surat
       FROM nominasi
       WHERE deleted_at IS NULL
         AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN')
         AND nip_peserta = $1
         AND kategori_id = $2
         AND tahun_anggaran = $3
         AND ($4::uuid IS NULL OR id <> $4)
       LIMIT 1`,
      [params.nipPeserta, params.kategoriId, params.tahunAnggaran, excludeId],
    );

    const existing = nipKatTahunRes.rows[0];
    if (existing) {
      return {
        code: 'DUPLICATE_NIP_PROGRAM_YEAR',
        message:
          'Nominasi ditolak (MOV-3): NIP peserta sudah memiliki nominasi aktif pada kategori dan tahun anggaran yang sama.',
        existing_id: existing.id,
        nomor_surat: existing.nomor_surat,
      };
    }
  }

  return null;
}

async function findSoftDuplicateMatches(
  executor: DbExecutor,
  params: {
    namaPeserta: string;
    instansiPengusul: string;
    tahunAnggaran: number;
    nipPeserta?: string;
    excludeId?: string;
  },
): Promise<SoftDuplicateMatchDTO[]> {
  const res = await executor.query<{
    id: string;
    nomor_surat: string;
    nama_peserta: string;
    nip_peserta: string;
    instansi_pengusul: string;
    tahun_anggaran: number;
    status_alur: StatusAlur;
    kategori_nama: string;
  }>(
    `SELECT
       n.id,
       n.nomor_surat,
       n.nama_peserta,
       n.nip_peserta,
       n.instansi_pengusul,
       n.tahun_anggaran,
       n.status_alur,
       k.nama_program AS kategori_nama
     FROM nominasi n
     INNER JOIN kategori k ON k.id = n.kategori_id
     WHERE n.deleted_at IS NULL
       AND n.status_alur NOT IN ('DITOLAK', 'DIBATALKAN')
       AND LOWER(TRIM(n.nama_peserta)) = LOWER(TRIM($1))
       AND LOWER(TRIM(n.instansi_pengusul)) = LOWER(TRIM($2))
       AND n.tahun_anggaran = $3
       AND ($4::text IS NULL OR n.nip_peserta <> $4)
       AND ($5::uuid IS NULL OR n.id <> $5)
     ORDER BY n.updated_at DESC
     LIMIT 5`,
    [
      params.namaPeserta,
      params.instansiPengusul,
      params.tahunAnggaran,
      params.nipPeserta ?? null,
      params.excludeId ?? null,
    ],
  );

  return res.rows.map((row) => ({
    id: row.id,
    nomor_surat: row.nomor_surat,
    nama_peserta: row.nama_peserta,
    nip_peserta_masked: maskNipOfficer(row.nip_peserta),
    instansi_pengusul: row.instansi_pengusul,
    tahun_anggaran: Number(row.tahun_anggaran),
    status_alur: row.status_alur,
    kategori_nama: row.kategori_nama,
  }));
}

function extractPgUniqueInfo(err: unknown): { code?: string; constraint?: string; message: string } {
  if (typeof err !== 'object' || err === null) {
    return { message: String(err) };
  }
  const obj = err as { code?: unknown; constraint?: unknown; message?: unknown; cause?: unknown };
  if (typeof obj.code === 'string') {
    return {
      code: obj.code,
      constraint: typeof obj.constraint === 'string' ? obj.constraint : undefined,
      message: typeof obj.message === 'string' ? obj.message : '',
    };
  }
  if (obj.cause !== undefined) {
    return extractPgUniqueInfo(obj.cause);
  }
  return { message: typeof obj.message === 'string' ? obj.message : '' };
}

function isPengesahanUniqueCollision(err: unknown): boolean {
  const info = extractPgUniqueInfo(err);
  if (info.code !== '23505') return false;
  const combined = `${info.constraint ?? ''} ${info.message}`;
  return (
    combined.includes('pengesahan_nomor') ||
    combined.includes('nominasi_pengesahan_nomor_key')
  );
}

function classifyPg23505(err: unknown): Mov3DuplicateError | null {
  const info = extractPgUniqueInfo(err);
  if (info.code !== '23505') return null;

  const combined = `${info.constraint ?? ''} ${info.message}`;
  if (combined.includes('uq_nominasi_surat_nip_aktif')) {
    return new Mov3DuplicateError(
      'DUPLICATE_SURAT_NIP',
      'Nominasi ditolak (MOV-3): kombinasi Nomor Surat Pengantar dan NIP peserta sudah terdaftar aktif.',
      'constraint-uq_nominasi_surat_nip_aktif',
      '',
    );
  }
  if (combined.includes('uq_nominasi_nip_kategori_tahun_aktif')) {
    return new Mov3DuplicateError(
      'DUPLICATE_NIP_PROGRAM_YEAR',
      'Nominasi ditolak (MOV-3): NIP peserta sudah memiliki nominasi aktif pada kategori dan tahun anggaran yang sama.',
      'constraint-uq_nominasi_nip_kategori_tahun_aktif',
      '',
    );
  }
  return null;
}

async function recordDuplicateBlockedAudit(
  db: DbAdapter,
  params: {
    correlationId?: string;
    actorId: string;
    actorRole: string;
    error: Mov3DuplicateError;
    nomorSuratNorm: string;
    nipPeserta: string;
    kategoriId: string;
    tahunAnggaran: number;
    targetId?: string;
  },
): Promise<void> {
  const maskedNip = maskNipOfficer(params.nipPeserta);
  await recordAuditLog(db, {
    correlationId: params.correlationId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: 'DUPLICATE_BLOCKED',
    entityType: 'nominasi',
    entityId: params.targetId ?? params.error.existingId,
    summary: `Blokir duplikasi MOV-3 (${params.error.code}) untuk surat ${params.nomorSuratNorm} NIP ${maskedNip}`,
    details: {
      duplicate_code: params.error.code,
      existing_id: params.error.existingId,
      nomor_surat_norm: params.nomorSuratNorm,
      nip_peserta_masked: maskedNip,
      kategori_id: params.kategoriId,
      tahun_anggaran: params.tahunAnggaran,
    },
  });
}

async function assertReferenceEntitiesActive(
  tx: DbExecutor,
  kategoriId: string,
  negaraMitraId: string,
  checkKategori: boolean,
  checkNegara: boolean,
): Promise<void> {
  if (checkKategori) {
    const katRes = await tx.query<{ id: string }>(
      'SELECT id FROM kategori WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [kategoriId],
    );
    if (!katRes.rows[0]) {
      throw new AppError(422, 'INVALID_KATEGORI', 'Kategori beasiswa tidak ditemukan atau tidak aktif.');
    }
  }
  if (checkNegara) {
    const negRes = await tx.query<{ id: string }>(
      'SELECT id FROM negara_mitra WHERE id = $1 AND is_active = TRUE LIMIT 1',
      [negaraMitraId],
    );
    if (!negRes.rows[0]) {
      throw new AppError(422, 'INVALID_NEGARA_MITRA', 'Negara mitra tidak ditemukan atau tidak aktif.');
    }
  }
}

type NominasiFilters = z.infer<typeof nominasiFilterSchema>;

function buildNominasiFilterWhere(filters: NominasiFilters): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = ['n.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (filters.q) {
    params.push(`%${filters.q}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(n.nomor_surat ILIKE ${p} OR n.nama_peserta ILIKE ${p} OR n.nip_peserta ILIKE ${p} OR n.perihal ILIKE ${p} OR n.instansi_pengusul ILIKE ${p})`,
    );
  }

  if (filters.status_alur) {
    params.push(filters.status_alur);
    conditions.push(`n.status_alur = $${params.length}`);
  }

  if (filters.disposisi_status) {
    params.push(filters.disposisi_status);
    conditions.push(`n.disposisi_status = $${params.length}`);
  }

  if (filters.kategori_id) {
    params.push(filters.kategori_id);
    conditions.push(`n.kategori_id = $${params.length}`);
  }

  if (filters.negara_mitra_id) {
    params.push(filters.negara_mitra_id);
    conditions.push(`n.negara_mitra_id = $${params.length}`);
  }

  if (filters.tahun_anggaran !== undefined) {
    params.push(filters.tahun_anggaran);
    conditions.push(`n.tahun_anggaran = $${params.length}`);
  }

  const instansiFilter = filters.instansi_pengusul || filters.instansi;
  if (instansiFilter) {
    params.push(instansiFilter);
    conditions.push(`LOWER(TRIM(n.instansi_pengusul)) = LOWER(TRIM($${params.length}))`);
  }

  return {
    whereSql: `WHERE ${conditions.join(' AND ')}`,
    params,
  };
}

type DisposeOperation = 'ASSIGN_PIC' | 'DIPROSES' | 'SELESAI' | 'RETURN_TO_REVISION' | 'DITOLAK';

function resolveDisposeOperation(payload: z.infer<typeof disposeNominasiSchema>): DisposeOperation {
  const candidates = new Set<DisposeOperation>();

  if (payload.action === 'ASSIGN_PIC') candidates.add('ASSIGN_PIC');
  if (payload.action === 'START_PROCESS') candidates.add('DIPROSES');
  if (payload.action === 'COMPLETE_DISPOSITION') candidates.add('SELESAI');
  if (payload.action === 'RETURN_TO_REVISION') candidates.add('RETURN_TO_REVISION');
  if (payload.action === 'DITOLAK') candidates.add('DITOLAK');

  if (payload.target_status === 'DISPOSISI_BARU') candidates.add('ASSIGN_PIC');
  if (payload.target_status === 'DISPOSISI_DIPROSES' && payload.disposisi_status !== 'SELESAI') {
    candidates.add('DIPROSES');
  }
  if (payload.target_status === 'PERLU_REVISI') candidates.add('RETURN_TO_REVISION');
  if (payload.target_status === 'DITOLAK') candidates.add('DITOLAK');

  if (payload.disposisi_status === 'BARU') candidates.add('ASSIGN_PIC');
  if (payload.disposisi_status === 'DIPROSES') candidates.add('DIPROSES');
  if (payload.disposisi_status === 'SELESAI') candidates.add('SELESAI');

  if (
    candidates.size === 0 &&
    (payload.pic_user_id !== undefined || payload.instruksi_disposisi !== undefined)
  ) {
    candidates.add('ASSIGN_PIC');
  }

  if (candidates.size !== 1) {
    throw new AppError(
      422,
      'VALIDATION_ERROR',
      'Kombinasi aksi atau status disposisi tidak valid.',
    );
  }

  return Array.from(candidates)[0];
}

function buildContentDispositionHeader(
  disposition: 'inline' | 'attachment',
  filename: string,
  fallback = 'dokumen.pdf',
): string {
  const cleanName = filename.replace(/[\x00-\x1F\x7F]/g, '').trim() || fallback;
  const asciiFallback =
    cleanName.replace(/[^\x20-\x7E]|["\\;/]/g, '_').trim() || fallback;
  const encodedUtf8 = encodeURIComponent(cleanName).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

export function createNominasiRouter(db: DbAdapter, config: AppConfig): Router {
  const router = Router();
  const uploadSinglePdf = createPdfUploadMiddleware(config);
  const endorsementService = new EndorsementService();

  // =========================================================================
  // STATIC ROUTES MUST BE REGISTERED BEFORE ANY PARAMETERIZED /:id ROUTES
  // (Reserve space here for Task 6 /export-csv and Task 7 /agencies-summary)
  // =========================================================================

  router.get(
    '/export-csv',
    requireAuth,
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const actor = req.authUser!;
      const filters = nominasiFilterSchema.parse(req.query);
      const effectiveInstansi = filters.instansi_pengusul || filters.instansi;
      const { whereSql, params } = buildNominasiFilterWhere(filters);

      const dtos = await db.transaction(async (tx) => {
        const rowsRes = await tx.query<NominasiRow>(
          `${NOMINASI_SELECT_SQL}
           ${whereSql}
           ORDER BY n.instansi_pengusul ASC, n.created_at DESC, n.id ASC`,
          params,
        );
        const mapped = rowsRes.rows.map((row) => mapNominasiRow(row, false));

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'CSV_EXPORTED',
          entityType: 'nominasi',
          entityId: effectiveInstansi ?? 'ALL',
          summary: effectiveInstansi
            ? `Mengekspor CSV nominasi instansi ${effectiveInstansi} (${mapped.length} baris)`
            : `Mengekspor CSV nominasi seluruh instansi (${mapped.length} baris)`,
          details: {
            instansi_pengusul: effectiveInstansi ?? 'ALL',
            row_count: mapped.length,
            status_alur: filters.status_alur ?? null,
            disposisi_status: filters.disposisi_status ?? null,
            tahun_anggaran: filters.tahun_anggaran ?? null,
          },
        });

        return mapped;
      });

      const csvContent = buildAgencyCsv(dtos);
      const agencySlug = effectiveInstansi
        ? effectiveInstansi
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 60) || 'instansi'
        : 'semua-instansi';
      const dateStamp = new Date().toISOString().slice(0, 10);
      const safeFilename = `nominasi-ktln-${agencySlug}-${dateStamp}.csv`;

      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi/export-csv');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader('attachment', safeFilename, 'nominasi-ktln.csv'),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.status(200).send(csvContent);
    }),
  );

  router.get(
    '/agencies-summary',
    requireAuth,
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const filters = nominasiFilterSchema.parse(req.query);
      const { whereSql, params } = buildNominasiFilterWhere(filters);

      const summaryRes = await db.query<{
        instansi_pengusul: string;
        total: number;
        terdaftar: number;
        perlu_revisi: number;
        terverifikasi: number;
        disposisi: number;
        disahkan: number;
        ditolak: number;
      }>(
        `SELECT
           n.instansi_pengusul,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE n.status_alur = 'TERDAFTAR')::int AS terdaftar,
           COUNT(*) FILTER (WHERE n.status_alur = 'PERLU_REVISI')::int AS perlu_revisi,
           COUNT(*) FILTER (WHERE n.status_alur = 'TERVERIFIKASI')::int AS terverifikasi,
           COUNT(*) FILTER (WHERE n.status_alur IN ('DISPOSISI_BARU', 'DISPOSISI_DIPROSES'))::int AS disposisi,
           COUNT(*) FILTER (WHERE n.status_alur = 'DISAHKAN')::int AS disahkan,
           COUNT(*) FILTER (WHERE n.status_alur = 'DITOLAK')::int AS ditolak
         FROM nominasi n
         ${whereSql}
         GROUP BY n.instansi_pengusul
         ORDER BY total DESC, n.instansi_pengusul ASC`,
        params,
      );

      const items: AgencySummaryItem[] = summaryRes.rows.map((row) => ({
        instansi_pengusul: row.instansi_pengusul,
        total: Number(row.total),
        terdaftar: Number(row.terdaftar),
        perlu_revisi: Number(row.perlu_revisi),
        terverifikasi: Number(row.terverifikasi),
        disposisi: Number(row.disposisi),
        disahkan: Number(row.disahkan),
        ditolak: Number(row.ditolak),
      }));

      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi/agencies-summary');
      res.status(200).json({ items });
    }),
  );

  router.post(
    '/check-duplicate',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const payload = checkDuplicateSchema.parse(req.body ?? {});
      const nomorSuratNorm = payload.nomor_surat
        ? normalizeNomorSurat(payload.nomor_surat)
        : undefined;

      const hardConflict = await detectHardConflict(db, {
        nomorSuratNorm,
        nipPeserta: payload.nip_peserta,
        kategoriId: payload.kategori_id,
        tahunAnggaran: payload.tahun_anggaran,
        excludeId: payload.exclude_id,
      });

      let matches: SoftDuplicateMatchDTO[] = [];
      if (
        payload.nama_peserta &&
        payload.instansi_pengusul &&
        payload.tahun_anggaran !== undefined
      ) {
        matches = await findSoftDuplicateMatches(db, {
          namaPeserta: payload.nama_peserta,
          instansiPengusul: payload.instansi_pengusul,
          tahunAnggaran: payload.tahun_anggaran,
          nipPeserta: payload.nip_peserta,
          excludeId: payload.exclude_id,
        });
      }

      res.status(200).json({
        has_soft_duplicate: matches.length > 0,
        hard_conflict: hardConflict,
        matches,
      });
    }),
  );

  router.get(
    '/',
    requireAuth,
    asyncHandler(async (req, res) => {
      const startMs = performance.now();
      const query = listQuerySchema.parse(req.query);
      const offset = (query.page - 1) * query.limit;
      const { whereSql, params } = buildNominasiFilterWhere(query);

      const countRes = await db.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM nominasi n ${whereSql}`,
        params,
      );
      const total = Number(countRes.rows[0]?.total ?? 0);

      const listParams = [...params, query.limit, offset];
      const limitParam = `$${listParams.length - 1}`;
      const offsetParam = `$${listParams.length}`;

      const rowsRes = await db.query<NominasiRow>(
        `${NOMINASI_SELECT_SQL}
         ${whereSql}
         ORDER BY n.created_at DESC, n.id ASC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
        listParams,
      );

      recordQueryTimingHeader(res, startMs, 'GET /api/nominasi');
      res.status(200).json({
        items: rowsRes.rows.map((row) => mapNominasiRow(row, false)),
        total,
        page: query.page,
        limit: query.limit,
      });
    }),
  );

  router.post(
    '/',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    uploadSinglePdf,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const uploadedFile = req.file;
      let storedPdf: StoredPdfMetadata | null = null;

      try {
        if (!uploadedFile) {
          throw new AppError(422, 'PDF_REQUIRED', 'Berkas PDF nominasi wajib dilampirkan.');
        }

        storedPdf = await inspectAndValidatePdf(uploadedFile, activeConfig.maxPdfBytes);
        const payload = createNominasiSchema.parse(req.body ?? {});
        const nomorSuratNorm = normalizeNomorSurat(payload.nomor_surat);
        const newId = randomUUID();

        let createdDto: NominasiDTO;
        try {
          createdDto = await db.transaction(async (tx) => {
            await assertReferenceEntitiesActive(
              tx,
              payload.kategori_id,
              payload.negara_mitra_id,
              true,
              true,
            );

            const hardConflict = await detectHardConflict(tx, {
              nomorSuratNorm,
              nipPeserta: payload.nip_peserta,
              kategoriId: payload.kategori_id,
              tahunAnggaran: payload.tahun_anggaran,
            });
            if (hardConflict) {
              throw new Mov3DuplicateError(
                hardConflict.code,
                hardConflict.message,
                hardConflict.existing_id,
                hardConflict.nomor_surat,
              );
            }

            const softMatches = await findSoftDuplicateMatches(tx, {
              namaPeserta: payload.nama_peserta,
              instansiPengusul: payload.instansi_pengusul,
              tahunAnggaran: payload.tahun_anggaran,
              nipPeserta: payload.nip_peserta,
            });

            if (softMatches.length > 0 && !payload.confirm_soft_duplicate) {
              throw new AppError(
                409,
                'SOFT_DUPLICATE_WARNING',
                'Ditemukan nominasi aktif dengan nama peserta, instansi pengusul, dan tahun anggaran yang sama pada NIP berbeda. Konfirmasi untuk melanjutkan.',
                { matches: softMatches },
              );
            }

            await tx.query(
              `INSERT INTO nominasi (
                 id, nomor_surat, nomor_surat_norm, tanggal_surat, tahun_anggaran,
                 perihal, instansi_pengusul, nama_peserta, nip_peserta, jabatan_peserta,
                 kategori_id, negara_mitra_id,
                 pdf_original_name, pdf_storage_key, pdf_size_bytes, pdf_sha256, pdf_version,
                 status_alur, checklist_syarat, disposisi_status, created_by, row_version
               ) VALUES (
                 $1, $2, $3, $4::date, $5,
                 $6, $7, $8, $9, $10,
                 $11, $12,
                 $13, $14, $15, $16, 1,
                 'TERDAFTAR', $17::jsonb, 'BELUM', $18, 1
               )`,
              [
                newId,
                payload.nomor_surat,
                nomorSuratNorm,
                payload.tanggal_surat,
                payload.tahun_anggaran,
                payload.perihal,
                payload.instansi_pengusul,
                payload.nama_peserta,
                payload.nip_peserta,
                payload.jabatan_peserta,
                payload.kategori_id,
                payload.negara_mitra_id,
                storedPdf!.originalName,
                storedPdf!.storageKey,
                storedPdf!.sizeBytes,
                storedPdf!.sha256,
                JSON.stringify(ALL_FALSE_CHECKLIST),
                actor.id,
              ],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_CREATED',
              entityType: 'nominasi',
              entityId: newId,
              summary: `Mencatat nominasi ${nomorSuratNorm} atas nama ${payload.nama_peserta}`,
              details: {
                nomor_surat_norm: nomorSuratNorm,
                nip_peserta_masked: maskNipOfficer(payload.nip_peserta),
                kategori_id: payload.kategori_id,
                negara_mitra_id: payload.negara_mitra_id,
                tahun_anggaran: payload.tahun_anggaran,
                pdf_sha256: storedPdf!.sha256,
              },
            });

            if (softMatches.length > 0 && payload.confirm_soft_duplicate) {
              await recordAuditLog(tx, {
                correlationId: req.correlationId,
                actorId: actor.id,
                actorRole: actor.role,
                action: 'SOFT_DUPLICATE_OVERRIDDEN',
                entityType: 'nominasi',
                entityId: newId,
                summary: `Konfirmasi lanjut peringatan lunak duplikat untuk ${payload.nama_peserta} (${payload.instansi_pengusul}, ${payload.tahun_anggaran})`,
                details: {
                  matched_ids: softMatches.map((m) => m.id),
                  nip_peserta_masked: maskNipOfficer(payload.nip_peserta),
                },
              });
            }

            const createdRow = await fetchNominasiRowById(tx, newId);
            if (!createdRow) {
              throw new Error('Failed to load newly created nominasi row');
            }
            return mapNominasiRow(createdRow, true);
          });
        } catch (err) {
          const dupErr = err instanceof Mov3DuplicateError ? err : classifyPg23505(err);
          if (dupErr) {
            await recordDuplicateBlockedAudit(db, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              error: dupErr,
              nomorSuratNorm,
              nipPeserta: payload.nip_peserta,
              kategoriId: payload.kategori_id,
              tahunAnggaran: payload.tahun_anggaran,
            });
            throw new AppError(409, dupErr.code, dupErr.message, {
              existing_id: dupErr.existingId,
            });
          }
          throw err;
        }

        res.status(201).json(createdDto);
      } catch (err) {
        await deletePdfFileQuietly(uploadedFile?.path);
        throw err;
      }
    }),
  );

  // =========================================================================
  // PARAMETERIZED /:id ROUTES
  // =========================================================================

  router.get(
    '/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const { id } = uuidParamSchema.parse(req.params);
      const row = await fetchNominasiRowById(db, id);
      if (!row) {
        throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
      }

      const includeRawNip = req.authUser!.role === 'VERIFIKATOR';
      res.status(200).json(mapNominasiRow(row, includeRawNip));
    }),
  );

  router.put(
    '/:id',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    uploadSinglePdf,
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;
      const uploadedFile = req.file;

      try {
        const { id } = uuidParamSchema.parse(req.params);
        const storedPdf = uploadedFile
          ? await inspectAndValidatePdf(uploadedFile, activeConfig.maxPdfBytes)
          : null;
        const payload = updateNominasiSchema.parse(req.body ?? {});

        let oldPdfKeyToDelete: string | null = null;
        let auditNip = '';
        let auditNomorNorm = '';
        let auditKategoriId = '';
        let auditTahun = 0;

        let updatedDto: NominasiDTO;
        try {
          updatedDto = await db.transaction(async (tx) => {
            const lockRes = await tx.query<{
              id: string;
              status_alur: StatusAlur;
              row_version: number;
              pdf_storage_key: string;
              pdf_original_name: string;
              pdf_size_bytes: number;
              pdf_sha256: string;
              pdf_version: number;
              checklist_syarat: Partial<ChecklistSyarat> | null;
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
            }>(
              `SELECT
                 id, status_alur, row_version,
                 pdf_storage_key, pdf_original_name, pdf_size_bytes, pdf_sha256, pdf_version,
                 checklist_syarat,
                 nomor_surat, TO_CHAR(tanggal_surat, 'YYYY-MM-DD') AS tanggal_surat,
                 tahun_anggaran, perihal, instansi_pengusul, nama_peserta,
                 nip_peserta, jabatan_peserta, kategori_id, negara_mitra_id
               FROM nominasi
               WHERE id = $1 AND deleted_at IS NULL
               FOR UPDATE`,
              [id],
            );

            const existing = lockRes.rows[0];
            if (!existing) {
              throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
            }

            if (existing.status_alur !== 'TERDAFTAR' && existing.status_alur !== 'PERLU_REVISI') {
              throw new AppError(
                409,
                'INVALID_STATUS_FOR_EDIT',
                `Nominasi berstatus ${existing.status_alur} tidak dapat disunting melalui formulir edit.`,
              );
            }

            if (payload.row_version !== Number(existing.row_version)) {
              throw new AppError(
                409,
                'VERSION_CONFLICT',
                'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum menyimpan.',
              );
            }

            const nextNomorSurat = payload.nomor_surat ?? existing.nomor_surat;
            const nextNomorSuratNorm = normalizeNomorSurat(nextNomorSurat);
            const nextTanggalSurat = payload.tanggal_surat ?? existing.tanggal_surat;
            const nextTahun = payload.tahun_anggaran ?? Number(existing.tahun_anggaran);
            const nextPerihal = payload.perihal ?? existing.perihal;
            const nextInstansi = payload.instansi_pengusul ?? existing.instansi_pengusul;
            const nextNamaPeserta = payload.nama_peserta ?? existing.nama_peserta;
            const nextNipPeserta = payload.nip_peserta ?? existing.nip_peserta;
            const nextJabatanPeserta = payload.jabatan_peserta ?? existing.jabatan_peserta;
            const nextKategoriId = payload.kategori_id ?? existing.kategori_id;
            const nextNegaraId = payload.negara_mitra_id ?? existing.negara_mitra_id;

            auditNip = nextNipPeserta;
            auditNomorNorm = nextNomorSuratNorm;
            auditKategoriId = nextKategoriId;
            auditTahun = nextTahun;

            await assertReferenceEntitiesActive(
              tx,
              nextKategoriId,
              nextNegaraId,
              nextKategoriId !== existing.kategori_id,
              nextNegaraId !== existing.negara_mitra_id,
            );

            const hardConflict = await detectHardConflict(tx, {
              nomorSuratNorm: nextNomorSuratNorm,
              nipPeserta: nextNipPeserta,
              kategoriId: nextKategoriId,
              tahunAnggaran: nextTahun,
              excludeId: existing.id,
            });
            if (hardConflict) {
              throw new Mov3DuplicateError(
                hardConflict.code,
                hardConflict.message,
                hardConflict.existing_id,
                hardConflict.nomor_surat,
              );
            }

            const identityChanged =
              nextNamaPeserta.trim().toLowerCase() !== existing.nama_peserta.trim().toLowerCase() ||
              nextInstansi.trim().toLowerCase() !== existing.instansi_pengusul.trim().toLowerCase() ||
              nextTahun !== Number(existing.tahun_anggaran) ||
              nextNipPeserta !== existing.nip_peserta;

            let softMatches: SoftDuplicateMatchDTO[] = [];
            if (identityChanged) {
              softMatches = await findSoftDuplicateMatches(tx, {
                namaPeserta: nextNamaPeserta,
                instansiPengusul: nextInstansi,
                tahunAnggaran: nextTahun,
                nipPeserta: nextNipPeserta,
                excludeId: existing.id,
              });
              if (softMatches.length > 0 && !payload.confirm_soft_duplicate) {
                throw new AppError(
                  409,
                  'SOFT_DUPLICATE_WARNING',
                  'Ditemukan nominasi aktif dengan nama peserta, instansi pengusul, dan tahun anggaran yang sama pada NIP berbeda. Konfirmasi untuk melanjutkan.',
                  { matches: softMatches },
                );
              }
            }

            const nextPdfOriginalName = storedPdf ? storedPdf.originalName : existing.pdf_original_name;
            const nextPdfStorageKey = storedPdf ? storedPdf.storageKey : existing.pdf_storage_key;
            const nextPdfSizeBytes = storedPdf ? storedPdf.sizeBytes : Number(existing.pdf_size_bytes);
            const nextPdfSha256 = storedPdf ? storedPdf.sha256 : existing.pdf_sha256;
            const nextPdfVersion = storedPdf
              ? Number(existing.pdf_version) + 1
              : Number(existing.pdf_version);

            if (storedPdf) {
              oldPdfKeyToDelete = existing.pdf_storage_key;
            }

            const coreIdentityChanged =
              nextNomorSuratNorm !== normalizeNomorSurat(existing.nomor_surat) ||
              nextNipPeserta !== existing.nip_peserta ||
              nextKategoriId !== existing.kategori_id ||
              nextNegaraId !== existing.negara_mitra_id ||
              nextTahun !== Number(existing.tahun_anggaran);

            const shouldResetChecklist =
              existing.status_alur === 'PERLU_REVISI' && (Boolean(storedPdf) || coreIdentityChanged);

            const nextChecklist = shouldResetChecklist
              ? ALL_FALSE_CHECKLIST
              : normalizeChecklist(existing.checklist_syarat);

            await tx.query(
              `UPDATE nominasi
               SET
                 nomor_surat = $1,
                 nomor_surat_norm = $2,
                 tanggal_surat = $3::date,
                 tahun_anggaran = $4,
                 perihal = $5,
                 instansi_pengusul = $6,
                 nama_peserta = $7,
                 nip_peserta = $8,
                 jabatan_peserta = $9,
                 kategori_id = $10,
                 negara_mitra_id = $11,
                 pdf_original_name = $12,
                 pdf_storage_key = $13,
                 pdf_size_bytes = $14,
                 pdf_sha256 = $15,
                 pdf_version = $16,
                 checklist_syarat = $17::jsonb,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $18`,
              [
                nextNomorSurat,
                nextNomorSuratNorm,
                nextTanggalSurat,
                nextTahun,
                nextPerihal,
                nextInstansi,
                nextNamaPeserta,
                nextNipPeserta,
                nextJabatanPeserta,
                nextKategoriId,
                nextNegaraId,
                nextPdfOriginalName,
                nextPdfStorageKey,
                nextPdfSizeBytes,
                nextPdfSha256,
                nextPdfVersion,
                JSON.stringify(nextChecklist),
                existing.id,
              ],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_UPDATED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Memperbarui berkas nominasi ${nextNomorSuratNorm} (${existing.status_alur})`,
              details: {
                nomor_surat_norm: nextNomorSuratNorm,
                nip_peserta_masked: maskNipOfficer(nextNipPeserta),
                pdf_replaced: Boolean(storedPdf),
                pdf_version: nextPdfVersion,
                checklist_reset: shouldResetChecklist,
              },
            });

            if (softMatches.length > 0 && payload.confirm_soft_duplicate) {
              await recordAuditLog(tx, {
                correlationId: req.correlationId,
                actorId: actor.id,
                actorRole: actor.role,
                action: 'SOFT_DUPLICATE_OVERRIDDEN',
                entityType: 'nominasi',
                entityId: existing.id,
                summary: `Konfirmasi lanjut peringatan lunak duplikat saat sunting ${nextNamaPeserta}`,
                details: {
                  matched_ids: softMatches.map((m) => m.id),
                  nip_peserta_masked: maskNipOfficer(nextNipPeserta),
                },
              });
            }

            const refreshedRow = await fetchNominasiRowById(tx, existing.id);
            if (!refreshedRow) {
              throw new Error('Failed to load updated nominasi row');
            }
            return mapNominasiRow(refreshedRow, true);
          });
        } catch (err) {
          const dupErr = err instanceof Mov3DuplicateError ? err : classifyPg23505(err);
          if (dupErr) {
            await recordDuplicateBlockedAudit(db, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              error: dupErr,
              nomorSuratNorm: auditNomorNorm,
              nipPeserta: auditNip,
              kategoriId: auditKategoriId,
              tahunAnggaran: auditTahun,
              targetId: id,
            });
            throw new AppError(409, dupErr.code, dupErr.message, {
              existing_id: dupErr.existingId,
            });
          }
          throw err;
        }

        // Only unlink the old PDF AFTER the DB transaction has committed
        if (oldPdfKeyToDelete) {
          await deletePdfByKeyQuietly(activeConfig.uploadDir, oldPdfKeyToDelete);
        }

        res.status(200).json(updatedDto);
      } catch (err) {
        await deletePdfFileQuietly(uploadedFile?.path);
        throw err;
      }
    }),
  );

  router.delete(
    '/:id',
    requireAuth,
    requireRole(['ADMIN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const body = deleteNominasiSchema.parse(req.body ?? {});

      const deletedDto = await db.transaction(async (tx) => {
        const lockRes = await tx.query<{
          id: string;
          status_alur: StatusAlur;
          nomor_surat_norm: string;
          nip_peserta: string;
          nama_peserta: string;
        }>(
          `SELECT id, status_alur, nomor_surat_norm, nip_peserta, nama_peserta
           FROM nominasi
           WHERE id = $1 AND deleted_at IS NULL
           FOR UPDATE`,
          [id],
        );

        const existing = lockRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
        }

        if (existing.status_alur === 'DISAHKAN') {
          throw new AppError(
            409,
            'IMMUTABLE_RECORD',
            'Nominasi yang telah disahkan (DISAHKAN) bersifat imutabel dan tidak dapat dibatalkan.',
          );
        }

        const reason = body.alasan ?? 'Dibatalkan dan dihapus lunak oleh Administrator';
        await tx.query(
          `UPDATE nominasi
           SET
             status_alur = 'DIBATALKAN',
             deleted_at = NOW(),
             alasan_terminal = $1,
             terminal_from_status = $2,
             row_version = row_version + 1,
             updated_at = NOW()
           WHERE id = $3`,
          [reason, existing.status_alur, existing.id],
        );

        await recordAuditLog(tx, {
          correlationId: req.correlationId,
          actorId: actor.id,
          actorRole: actor.role,
          action: 'NOMINASI_DELETED',
          entityType: 'nominasi',
          entityId: existing.id,
          summary: `Membatalkan dan menghapus lunak nominasi ${existing.nomor_surat_norm} (${existing.nama_peserta})`,
          details: {
            nomor_surat_norm: existing.nomor_surat_norm,
            nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
            terminal_from_status: existing.status_alur,
            alasan: reason,
          },
        });

        const updatedRow = await fetchNominasiRowById(tx, existing.id, true);
        if (!updatedRow) {
          throw new Error('Failed to load soft-deleted nominasi row');
        }
        return mapNominasiRow(updatedRow, false);
      });

      res.status(200).json(deletedDto);
    }),
  );

  router.get(
    '/:id/pdf',
    requireAuth,
    asyncHandler(async (req, res, next) => {
      const { id } = uuidParamSchema.parse(req.params);
      const activeConfig = (req.app.locals.config as AppConfig | undefined) ?? config;

      const fileRes = await db.query<{
        pdf_storage_key: string;
        pdf_original_name: string;
      }>(
        `SELECT pdf_storage_key, pdf_original_name
         FROM nominasi
         WHERE id = $1 AND deleted_at IS NULL
         LIMIT 1`,
        [id],
      );

      const record = fileRes.rows[0];
      if (!record) {
        throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
      }

      const fullPath = resolveSafePdfPath(activeConfig.uploadDir, record.pdf_storage_key);
      let stat: fs.Stats;
      try {
        stat = await fs.promises.stat(fullPath);
      } catch {
        throw new AppError(404, 'PDF_FILE_NOT_FOUND', 'Berkas PDF tidak ditemukan di penyimpanan.');
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader('inline', record.pdf_original_name, 'dokumen.pdf'),
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(stat.size));

      const stream = fs.createReadStream(fullPath);
      stream.on('error', (err) => {
        if (!res.headersSent) {
          next(err);
        } else {
          res.destroy(err);
        }
      });
      stream.pipe(res);
    }),
  );

  router.patch(
    '/:id/verify',
    requireAuth,
    requireRole(['VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = verifyNominasiSchema.parse(req.body ?? {});

      if (payload.target_status && payload.action && payload.target_status !== payload.action) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'target_status dan action tidak boleh berbeda.',
        );
      }
      const targetStatus = payload.target_status ?? payload.action;
      if (!targetStatus) {
        throw new AppError(
          422,
          'VALIDATION_ERROR',
          'target_status wajib diisi (PERLU_REVISI atau TERVERIFIKASI).',
        );
      }

      const updatedDto = await db.transaction(async (tx) => {
        const lockRes = await tx.query<{
          id: string;
          status_alur: StatusAlur;
          row_version: number;
          checklist_syarat: Partial<ChecklistSyarat> | null;
          catatan_verifikasi_internal: string | null;
          nomor_surat_norm: string;
          nip_peserta: string;
        }>(
          `SELECT
             id, status_alur, row_version, checklist_syarat,
             catatan_verifikasi_internal, nomor_surat_norm, nip_peserta
           FROM nominasi
           WHERE id = $1 AND deleted_at IS NULL
           FOR UPDATE`,
          [id],
        );

        const existing = lockRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
        }

        if (payload.row_version !== Number(existing.row_version)) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum menyimpan.',
          );
        }

        if (!canTransition(existing.status_alur, targetStatus, actor.role)) {
          throw new AppError(
            409,
            'INVALID_TRANSITION',
            `Transisi status verifikasi dari ${existing.status_alur} ke ${targetStatus} tidak diizinkan.`,
          );
        }

        const mergedChecklist = normalizeChecklist(existing.checklist_syarat);
        if (payload.checklist_syarat) {
          for (const key of CHECKLIST_KEYS) {
            if (payload.checklist_syarat[key] !== undefined) {
              mergedChecklist[key] = payload.checklist_syarat[key]!;
            }
          }
        }

        const nextInternalNote =
          payload.catatan_verifikasi_internal !== undefined
            ? payload.catatan_verifikasi_internal || null
            : existing.catatan_verifikasi_internal;

        if (targetStatus === 'PERLU_REVISI') {
          const revisionNote = (payload.catatan_revisi_publik ?? '').trim();
          if (!revisionNote) {
            throw new AppError(
              422,
              'REVISION_NOTE_REQUIRED',
              'Catatan revisi publik wajib diisi saat mengembalikan berkas untuk revisi.',
            );
          }

          await tx.query(
            `UPDATE nominasi
             SET
               status_alur = 'PERLU_REVISI',
               checklist_syarat = $1::jsonb,
               verifikator_id = $2,
               catatan_revisi_publik = $3,
               catatan_verifikasi_internal = $4,
               verified_at = NULL,
               row_version = row_version + 1,
               updated_at = NOW()
             WHERE id = $5`,
            [
              JSON.stringify(mergedChecklist),
              actor.id,
              revisionNote,
              nextInternalNote,
              existing.id,
            ],
          );

          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: actor.id,
            actorRole: actor.role,
            action: 'NOMINASI_REVISION_REQUESTED',
            entityType: 'nominasi',
            entityId: existing.id,
            summary: `Meminta revisi berkas nominasi ${existing.nomor_surat_norm}`,
            details: {
              from_status: existing.status_alur,
              to_status: 'PERLU_REVISI',
              checklist_syarat: mergedChecklist,
              catatan_revisi_publik: revisionNote,
              nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
            },
          });
        } else {
          const missingKeys = CHECKLIST_KEYS.filter((k) => !mergedChecklist[k]);
          if (missingKeys.length > 0) {
            throw new AppError(
              422,
              'CHECKLIST_INCOMPLETE',
              'Seluruh 5 butir checklist syarat administrasi harus terpenuhi sebelum status TERVERIFIKASI.',
              { missing_keys: missingKeys },
            );
          }

          await tx.query(
            `UPDATE nominasi
             SET
               status_alur = 'TERVERIFIKASI',
               checklist_syarat = $1::jsonb,
               verifikator_id = $2,
               catatan_revisi_publik = NULL,
               catatan_verifikasi_internal = $3,
               verified_at = NOW(),
               row_version = row_version + 1,
               updated_at = NOW()
             WHERE id = $4`,
            [JSON.stringify(mergedChecklist), actor.id, nextInternalNote, existing.id],
          );

          await recordAuditLog(tx, {
            correlationId: req.correlationId,
            actorId: actor.id,
            actorRole: actor.role,
            action: 'NOMINASI_VERIFIED',
            entityType: 'nominasi',
            entityId: existing.id,
            summary: `Memverifikasi lengkap 5 syarat nominasi ${existing.nomor_surat_norm}`,
            details: {
              from_status: existing.status_alur,
              to_status: 'TERVERIFIKASI',
              checklist_syarat: mergedChecklist,
              nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
            },
          });
        }

        const refreshed = await fetchNominasiRowById(tx, existing.id);
        if (!refreshed) {
          throw new Error('Failed to load verified nominasi row');
        }
        return mapNominasiRow(refreshed, true);
      });

      res.status(200).json(updatedDto);
    }),
  );

  router.patch(
    '/:id/dispose',
    requireAuth,
    requireRole(['PIMPINAN', 'VERIFIKATOR']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = disposeNominasiSchema.parse(req.body ?? {});
      const operation = resolveDisposeOperation(payload);

      if (actor.role === 'VERIFIKATOR') {
        if (
          (operation !== 'DIPROSES' && operation !== 'SELESAI') ||
          payload.pic_user_id !== undefined ||
          payload.instruksi_disposisi !== undefined
        ) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'Verifikator PIC hanya dapat memperbarui progres disposisi (DIPROSES/SELESAI).',
          );
        }
      }

      const updatedDto = await db.transaction(async (tx) => {
        const lockRes = await tx.query<{
          id: string;
          status_alur: StatusAlur;
          disposisi_status: DisposisiStatus;
          pic_user_id: string | null;
          row_version: number;
          nomor_surat_norm: string;
          nip_peserta: string;
        }>(
          `SELECT
             id, status_alur, disposisi_status, pic_user_id,
             row_version, nomor_surat_norm, nip_peserta
           FROM nominasi
           WHERE id = $1 AND deleted_at IS NULL
           FOR UPDATE`,
          [id],
        );

        const existing = lockRes.rows[0];
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
        }

        if (actor.role === 'VERIFIKATOR' && actor.id !== existing.pic_user_id) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'Hanya PIC Verifikator yang ditunjuk yang dapat memperbarui progres disposisi ini.',
          );
        }

        if (payload.row_version !== Number(existing.row_version)) {
          throw new AppError(
            409,
            'VERSION_CONFLICT',
            'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum menyimpan.',
          );
        }

        switch (operation) {
          case 'ASSIGN_PIC': {
            if (!canTransition(existing.status_alur, 'DISPOSISI_BARU', actor.role)) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Penunjukan PIC hanya dapat dilakukan dari status TERVERIFIKASI (status saat ini: ${existing.status_alur}).`,
              );
            }

            const picUserId = payload.pic_user_id;
            const instruksi = (payload.instruksi_disposisi ?? '').trim();
            if (!picUserId) {
              throw new AppError(422, 'PIC_REQUIRED', 'PIC Verifikator wajib dipilih.');
            }
            if (!instruksi) {
              throw new AppError(
                422,
                'DISPOSITION_INSTRUCTION_REQUIRED',
                'Instruksi disposisi wajib diisi.',
              );
            }

            const picRes = await tx.query<{ id: string; full_name: string }>(
              `SELECT u.id, u.full_name
               FROM users u
               INNER JOIN roles r ON r.id = u.role_id
               WHERE u.id = $1 AND r.code = 'VERIFIKATOR' AND u.is_active = TRUE
               LIMIT 1`,
              [picUserId],
            );
            const picUser = picRes.rows[0];
            if (!picUser) {
              throw new AppError(
                422,
                'INVALID_PIC',
                'PIC harus merupakan akun VERIFIKATOR yang aktif.',
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DISPOSISI_BARU',
                 disposisi_status = 'BARU',
                 pic_user_id = $1,
                 instruksi_disposisi = $2,
                 pimpinan_id = $3,
                 disposed_at = NOW(),
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $4`,
              [picUser.id, instruksi, actor.id, existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_DISPOSED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Menerbitkan disposisi nominasi ${existing.nomor_surat_norm} kepada PIC ${picUser.full_name}`,
              details: {
                from_status: existing.status_alur,
                to_status: 'DISPOSISI_BARU',
                disposisi_status: 'BARU',
                pic_user_id: picUser.id,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }

          case 'DIPROSES': {
            if (
              existing.status_alur !== 'DISPOSISI_BARU' ||
              existing.disposisi_status !== 'BARU' ||
              !canTransition(existing.status_alur, 'DISPOSISI_DIPROSES', actor.role)
            ) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Status disposisi hanya dapat digerakkan ke DIPROSES dari DISPOSISI_BARU (saat ini: ${existing.status_alur}/${existing.disposisi_status}).`,
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DISPOSISI_DIPROSES',
                 disposisi_status = 'DIPROSES',
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $1`,
              [existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_DISPOSITION_UPDATED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Memproses disposisi nominasi ${existing.nomor_surat_norm} (DIPROSES)`,
              details: {
                from_status: existing.status_alur,
                to_status: 'DISPOSISI_DIPROSES',
                from_disposisi: existing.disposisi_status,
                to_disposisi: 'DIPROSES',
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }

          case 'SELESAI': {
            // Same-state status_alur update (DISPOSISI_DIPROSES -> DISPOSISI_DIPROSES); do NOT call canTransition.
            if (
              existing.status_alur !== 'DISPOSISI_DIPROSES' ||
              existing.disposisi_status !== 'DIPROSES'
            ) {
              throw new AppError(
                409,
                'INVALID_DISPOSITION_STATE',
                `Disposisi hanya dapat ditandai SELESAI saat berstatus DISPOSISI_DIPROSES/DIPROSES (saat ini: ${existing.status_alur}/${existing.disposisi_status}).`,
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 disposisi_status = 'SELESAI',
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $1`,
              [existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_DISPOSITION_UPDATED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Menyelesaikan tindak lanjut disposisi nominasi ${existing.nomor_surat_norm} (SELESAI)`,
              details: {
                status_alur: existing.status_alur,
                from_disposisi: existing.disposisi_status,
                to_disposisi: 'SELESAI',
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }

          case 'RETURN_TO_REVISION': {
            if (!canTransition(existing.status_alur, 'PERLU_REVISI', actor.role)) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Pengembalian ke revisi oleh Pimpinan hanya diizinkan dari status DISPOSISI_DIPROSES (saat ini: ${existing.status_alur}).`,
              );
            }

            const revisionNote = (payload.catatan_revisi_publik ?? '').trim();
            if (!revisionNote) {
              throw new AppError(
                422,
                'REVISION_NOTE_REQUIRED',
                'Catatan revisi publik wajib diisi saat mengembalikan berkas ke tahap revisi.',
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'PERLU_REVISI',
                 disposisi_status = 'BELUM',
                 pic_user_id = NULL,
                 instruksi_disposisi = NULL,
                 disposed_at = NULL,
                 catatan_revisi_publik = $1,
                 verified_at = NULL,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $2`,
              [revisionNote, existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_RETURNED_TO_REVISION',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Mengembalikan nominasi ${existing.nomor_surat_norm} ke status PERLU_REVISI`,
              details: {
                from_status: existing.status_alur,
                to_status: 'PERLU_REVISI',
                catatan_revisi_publik: revisionNote,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }

          case 'DITOLAK': {
            if (!canTransition(existing.status_alur, 'DITOLAK', actor.role)) {
              throw new AppError(
                409,
                'INVALID_TRANSITION',
                `Penolakan nominasi tidak diizinkan dari status ${existing.status_alur}.`,
              );
            }

            const reason = (payload.alasan_terminal ?? '').trim();
            if (!reason) {
              throw new AppError(
                422,
                'TERMINAL_REASON_REQUIRED',
                'Alasan penolakan wajib diisi.',
              );
            }

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DITOLAK',
                 alasan_terminal = $1,
                 terminal_from_status = $2,
                 pimpinan_id = $3,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $4`,
              [reason, existing.status_alur, actor.id, existing.id],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_REJECTED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Menolak nominasi ${existing.nomor_surat_norm} dari tahap ${existing.status_alur}`,
              details: {
                from_status: existing.status_alur,
                to_status: 'DITOLAK',
                terminal_from_status: existing.status_alur,
                alasan_terminal: reason,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });
            break;
          }
        }

        const refreshed = await fetchNominasiRowById(tx, existing.id);
        if (!refreshed) {
          throw new Error('Failed to load disposed nominasi row');
        }
        return mapNominasiRow(refreshed, actor.role === 'VERIFIKATOR');
      });

      res.status(200).json(updatedDto);
    }),
  );

  router.post(
    '/:id/endorse',
    requireAuth,
    requireRole(['PIMPINAN']),
    asyncHandler(async (req, res) => {
      const actor = req.authUser!;
      const { id } = uuidParamSchema.parse(req.params);
      const payload = endorseNominasiSchema.parse(req.body ?? {});

      const MAX_ENDORSE_ATTEMPTS = 5;
      let endorsedDto: NominasiDTO | null = null;

      for (let attempt = 1; attempt <= MAX_ENDORSE_ATTEMPTS; attempt += 1) {
        try {
          endorsedDto = await db.transaction(async (tx) => {
            const lockRes = await tx.query<{
              id: string;
              nomor_surat: string;
              nomor_surat_norm: string;
              tahun_anggaran: number;
              instansi_pengusul: string;
              nama_peserta: string;
              nip_peserta: string;
              pdf_sha256: string;
              status_alur: StatusAlur;
              disposisi_status: DisposisiStatus;
              row_version: number;
            }>(
              `SELECT
                 id, nomor_surat, nomor_surat_norm, tahun_anggaran,
                 instansi_pengusul, nama_peserta, nip_peserta, pdf_sha256,
                 status_alur, disposisi_status, row_version
               FROM nominasi
               WHERE id = $1 AND deleted_at IS NULL
               FOR UPDATE`,
              [id],
            );

            const existing = lockRes.rows[0];
            if (!existing) {
              throw new AppError(404, 'NOT_FOUND', 'Berkas nominasi tidak ditemukan.');
            }

            if (payload.row_version !== Number(existing.row_version)) {
              throw new AppError(
                409,
                'VERSION_CONFLICT',
                'Data nominasi telah diperbarui oleh pengguna lain. Muat ulang data sebelum mengesahkan.',
              );
            }

            if (
              !canTransition(existing.status_alur, 'DISAHKAN', actor.role) ||
              existing.disposisi_status !== 'SELESAI'
            ) {
              throw new AppError(
                409,
                'ENDORSEMENT_NOT_READY',
                `Pengesahan Tahap 04 hanya dapat dijalankan pada status DISPOSISI_DIPROSES dengan disposisi SELESAI (saat ini: ${existing.status_alur}/${existing.disposisi_status}).`,
              );
            }

            const userRes = await tx.query<{ password_hash: string; is_active: boolean }>(
              'SELECT password_hash, is_active FROM users WHERE id = $1 LIMIT 1',
              [actor.id],
            );
            const pimpinanUser = userRes.rows[0];
            if (
              !pimpinanUser ||
              !pimpinanUser.is_active ||
              !verifyPassword(payload.password, pimpinanUser.password_hash)
            ) {
              throw new AppError(
                401,
                'INVALID_PASSWORD',
                'Kata sandi konfirmasi Pimpinan tidak sesuai.',
              );
            }

            const issuedAt = new Date();
            const currentYear = issuedAt.getUTCFullYear();
            const yearPrefix = `BSRE-SIM-${currentYear}-`;
            const seqRes = await tx.query<{ pengesahan_nomor: string }>(
              `SELECT pengesahan_nomor
               FROM nominasi
               WHERE pengesahan_nomor LIKE $1
               ORDER BY LENGTH(pengesahan_nomor) DESC, pengesahan_nomor DESC
               LIMIT 1`,
              [`${yearPrefix}%`],
            );
            const latestNomor = seqRes.rows[0]?.pengesahan_nomor;
            const tailStr =
              latestNomor && latestNomor.startsWith(yearPrefix)
                ? latestNomor.slice(yearPrefix.length)
                : '';
            const parsedTail = tailStr ? Number.parseInt(tailStr, 10) : 0;
            const nextSequence =
              Number.isFinite(parsedTail) && parsedTail >= 0 ? parsedTail + 1 : 1;

            const endorsement = endorsementService.issueEndorsement(
              {
                id: existing.id,
                nomor_surat: existing.nomor_surat,
                nomor_surat_norm: existing.nomor_surat_norm,
                tahun_anggaran: Number(existing.tahun_anggaran),
                instansi_pengusul: existing.instansi_pengusul,
                nama_peserta: existing.nama_peserta,
                pdf_sha256: existing.pdf_sha256,
              },
              {
                id: actor.id,
                username: actor.username,
                full_name: actor.full_name,
              },
              { sequenceNumber: nextSequence, issuedAt },
            );

            await tx.query(
              `UPDATE nominasi
               SET
                 status_alur = 'DISAHKAN',
                 pimpinan_id = $1,
                 pengesahan_nomor = $2,
                 pengesahan_digest_sha256 = $3,
                 pengesahan_mode = $4,
                 endorsed_at = $5::timestamptz,
                 row_version = row_version + 1,
                 updated_at = NOW()
               WHERE id = $6`,
              [
                actor.id,
                endorsement.pengesahan_nomor,
                endorsement.pengesahan_digest_sha256,
                endorsement.pengesahan_mode,
                endorsement.endorsed_at,
                existing.id,
              ],
            );

            await recordAuditLog(tx, {
              correlationId: req.correlationId,
              actorId: actor.id,
              actorRole: actor.role,
              action: 'NOMINASI_ENDORSED',
              entityType: 'nominasi',
              entityId: existing.id,
              summary: `Mengesahkan Tahap 04 nominasi ${existing.nomor_surat_norm} (${endorsement.pengesahan_nomor})`,
              details: {
                pengesahan_nomor: endorsement.pengesahan_nomor,
                pengesahan_digest_sha256: endorsement.pengesahan_digest_sha256,
                pengesahan_mode: endorsement.pengesahan_mode,
                endorsed_at: endorsement.endorsed_at,
                nip_peserta_masked: maskNipOfficer(existing.nip_peserta),
              },
            });

            const refreshed = await fetchNominasiRowById(tx, existing.id);
            if (!refreshed) {
              throw new Error('Failed to load endorsed nominasi row');
            }
            return mapNominasiRow(refreshed, false);
          });
          break;
        } catch (err) {
          if (isPengesahanUniqueCollision(err) && attempt < MAX_ENDORSE_ATTEMPTS) {
            continue;
          }
          throw err;
        }
      }

      if (!endorsedDto) {
        throw new Error('Failed to issue endorsement after retries');
      }

      res.status(200).json(endorsedDto);
    }),
  );

  return router;
}
