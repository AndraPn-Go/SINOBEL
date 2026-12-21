import type {
  CHECKLIST_KEYS,
  DISPOSISI_STATUS,
  INTERNAL_ROLE_CODES,
  ROLE_CODES,
  SCHOLARSHIP_CATEGORIES,
  SKEMA_KEMITRAAN,
  STATUS_ALUR,
} from './constants';

export type InternalRoleCode = (typeof INTERNAL_ROLE_CODES)[number];
export type RoleCode = (typeof ROLE_CODES)[number];
export type StatusAlur = (typeof STATUS_ALUR)[number];
export type DisposisiStatus = (typeof DISPOSISI_STATUS)[number];
export type ScholarshipCategoryType = (typeof SCHOLARSHIP_CATEGORIES)[number];
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];
export type ChecklistSyarat = Record<ChecklistKey, boolean>;
export type SkemaKemitraan = (typeof SKEMA_KEMITRAAN)[number];

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
    correlationId: string;
  };
}

export interface AuthUserDTO {
  id: string;
  username: string;
  email?: string | null;
  role: RoleCode;
  role_name: string;
  full_name: string;
  nip_petugas_masked: string;
  jabatan: string;
  no_wa?: string | null;
  has_avatar?: boolean;
  avatar_url?: string | null;
  is_active: boolean;
}

export interface PesertaProfileDTO {
  id: string;
  email: string;
  full_name: string;
  nip_petugas: string | null;
  nip_petugas_masked: string;
  no_wa: string | null;
  instansi: string;
  has_avatar: boolean;
  avatar_url: string | null;
  updated_at: string;
}

export interface UserAdminDTO extends AuthUserDTO {
  nip_petugas: string;
  created_at: string;
  updated_at: string;
}

export interface PicOptionDTO {
  id: string;
  full_name: string;
  jabatan: string;
}

export interface KategoriDTO {
  id: string;
  kode_kategori: string;
  nama_program: string;
  jenis_dokumen: ScholarshipCategoryType;
  kuota_tahunan: number;
  deskripsi: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NegaraMitraDTO {
  id: string;
  kode_negara: string;
  nama_negara: string;
  lembaga_donor: string;
  skema_kemitraan: SkemaKemitraan;
  kawasan_geografis: string;
  fokus_sektor: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface NominasiDTO {
  id: string;
  nomor_surat: string;
  nomor_surat_norm: string;
  tanggal_surat: string;
  tahun_anggaran: number;
  perihal: string;
  instansi_pengusul: string;
  nama_peserta: string;
  nip_peserta_masked: string;
  nip_peserta?: string;
  jabatan_peserta: string;
  kategori_id: string;
  kategori_kode?: string;
  kategori_nama?: string;
  kategori_jenis?: ScholarshipCategoryType;
  negara_mitra_id: string;
  negara_kode?: string;
  negara_nama?: string;
  lembaga_donor?: string;
  pdf_original_name: string;
  pdf_size_bytes: number;
  pdf_sha256: string;
  pdf_version: number;
  status_alur: StatusAlur;
  checklist_syarat: ChecklistSyarat;
  verifikator_id: string | null;
  verifikator_name?: string | null;
  catatan_verifikasi_internal: string | null;
  catatan_revisi_publik: string | null;
  verified_at: string | null;
  disposisi_status: DisposisiStatus;
  pic_user_id: string | null;
  pic_name?: string | null;
  instruksi_disposisi: string | null;
  pimpinan_id: string | null;
  pimpinan_name?: string | null;
  disposed_at: string | null;
  pengesahan_nomor: string | null;
  pengesahan_digest_sha256: string | null;
  pengesahan_mode: string | null;
  endorsed_at: string | null;
  alasan_terminal: string | null;
  terminal_from_status: StatusAlur | null;
  created_by: string;
  peserta_user_id?: string | null;
  data_tambahan_json?: Record<string, string>;
  row_version: number;
  created_at: string;
  updated_at: string;
}

export type PublicStageStatus =
  | 'completed'
  | 'in_progress'
  | 'waiting'
  | 'revision'
  | 'rejected'
  | 'pending';

export interface PublicStageItem {
  stage: 1 | 2 | 3 | 4;
  code: string;
  label: string;
  status: PublicStageStatus;
  description: string;
}

export interface PublicStageInput {
  status_alur: StatusAlur;
  disposisi_status: DisposisiStatus;
  catatan_revisi_publik: string | null;
  alasan_terminal: string | null;
  terminal_from_status: StatusAlur | null;
  pengesahan_nomor: string | null;
}

export interface PublicStageResult {
  currentStage: 1 | 2 | 3 | 4;
  isTerminal: boolean;
  rejectedAtStage: 1 | 2 | 3 | 4 | null;
  revisionNote: string | null;
  terminalReason: string | null;
  endorsementNumber: string | null;
  endorsementMode: 'OFFLINE_SIMULATION' | null;
  endorsementLabel: string | null;
  stages: PublicStageItem[];
}

export interface PublicTrackDTO {
  nomor_surat: string;
  tanggal_surat: string;
  tahun_anggaran: number;
  instansi_pengusul: string;
  nama_peserta: string;
  nip_peserta_masked: string;
  kategori_program: string;
  negara_mitra: string;
  status_alur: StatusAlur;
  disposisi_status: DisposisiStatus;
  currentStage: 1 | 2 | 3 | 4;
  isTerminal: boolean;
  stages: PublicStageItem[];
  catatan_revisi_publik: string | null;
  alasan_terminal: string | null;
  pengesahan_nomor: string | null;
  pengesahan_digest_prefix: string | null;
  pengesahan_mode: 'OFFLINE_SIMULATION' | null;
  pengesahan_label: string | null;
  endorsed_at: string | null;
  updated_at: string;
}

export interface AuditLogDTO {
  id: number | string;
  correlation_id: string;
  actor_id: string | null;
  actor_name?: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface DashboardStatsDTO {
  kpi: {
    total_nominasi: number;
    terverifikasi: number;
    perlu_revisi: number;
    disahkan: number;
    ditolak: number;
    duplicate_blocked: number;
  };
  by_kategori: Array<{
    kategori_id: string;
    nama_program: string;
    jenis_dokumen: ScholarshipCategoryType;
    kuota_tahunan: number;
    total: number;
  }>;
  by_disposisi: {
    BELUM: number;
    BARU: number;
    DIPROSES: number;
    SELESAI: number;
  };
  top_negara: Array<{
    negara_mitra_id: string;
    nama_negara: string;
    skema_kemitraan: SkemaKemitraan;
    total: number;
  }>;
  recent_logs: AuditLogDTO[];
}

export interface AgencySummaryItem {
  instansi_pengusul: string;
  total: number;
  terdaftar: number;
  perlu_revisi: number;
  terverifikasi: number;
  disposisi: number;
  disahkan: number;
  ditolak: number;
}

export interface AlumniDTO {
  id: string;
  nama_lengkap: string;
  instansi: string;
  kategori_id: string | null;
  kategori_nama: string | null;
  kategori_jenis: ScholarshipCategoryType | null;
  negara_mitra_id: string | null;
  negara_nama: string | null;
  kampus_lembaga: string;
  tahun_lulus: number;
  ringkasan_capaian: string;
  tampil_publik: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicAlumniDTO {
  id: string;
  nama_lengkap: string;
  instansi: string;
  kategori_nama: string | null;
  negara_nama: string | null;
  kampus_lembaga: string;
  tahun_lulus: number;
  ringkasan_capaian: string;
}

export type NotificationCategory =
  | 'PENGAJUAN'
  | 'VERIFIKASI'
  | 'REVISI'
  | 'DISPOSISI'
  | 'PENGESAHAN'
  | 'PENOLAKAN'
  | 'SISTEM';

export interface NotificationDTO {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  link_path: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface PesertaOverviewDTO {
  tahun_anggaran: number;
  profile_complete: boolean;
  unread_notifications: number;
  active_application: {
    id: string;
    nomor_surat: string;
    kategori_id: string;
    kategori_nama: string;
    kategori_jenis: ScholarshipCategoryType;
    negara_nama: string;
    status_alur: StatusAlur;
    disposisi_status: DisposisiStatus;
    locked_for_year: boolean;
    updated_at: string;
  } | null;
  announcements: Array<{
    id: string;
    tag: string;
    title: string;
    body: string;
    dateLabel: string;
  }>;
}
