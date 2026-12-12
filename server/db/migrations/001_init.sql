-- SINOBEL Initial Schema (PostgreSQL 18.6 & PGlite compatible)
-- 1. roles
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE CHECK (code IN ('ADMIN', 'VERIFIKATOR', 'PIMPINAN')),
  name VARCHAR(80) NOT NULL,
  description TEXT NOT NULL
);

-- 2. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  role_id INT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  username VARCHAR(60) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  nip_petugas CHAR(18) NOT NULL CHECK (nip_petugas ~ '^[0-9]{18}$'),
  jabatan VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. kategori (6 skema murni Beasiswa & Pelatihan Luar Negeri ASN)
CREATE TABLE IF NOT EXISTS kategori (
  id UUID PRIMARY KEY,
  kode_kategori VARCHAR(30) NOT NULL UNIQUE,
  nama_program VARCHAR(150) NOT NULL,
  jenis_dokumen VARCHAR(80) NOT NULL CHECK (jenis_dokumen IN (
    'Beasiswa Magister Bilateral',
    'Beasiswa Doktoral Bilateral',
    'Beasiswa Multilateral',
    'Short Course & Pelatihan Teknis',
    'Fellowship & Riset Internasional',
    'Pelatihan Kepemimpinan Global'
  )),
  kuota_tahunan INT NOT NULL CHECK (kuota_tahunan >= 0),
  deskripsi TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. negara_mitra
CREATE TABLE IF NOT EXISTS negara_mitra (
  id UUID PRIMARY KEY,
  kode_negara VARCHAR(10) NOT NULL UNIQUE,
  nama_negara VARCHAR(100) NOT NULL,
  lembaga_donor VARCHAR(150) NOT NULL,
  skema_kemitraan VARCHAR(20) NOT NULL CHECK (skema_kemitraan IN ('BILATERAL', 'MULTILATERAL')),
  kawasan_geografis VARCHAR(80) NOT NULL,
  fokus_sektor VARCHAR(150) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. nominasi
CREATE TABLE IF NOT EXISTS nominasi (
  id UUID PRIMARY KEY,
  nomor_surat VARCHAR(120) NOT NULL,
  nomor_surat_norm VARCHAR(120) NOT NULL,
  tanggal_surat DATE NOT NULL,
  tahun_anggaran INT NOT NULL CHECK (tahun_anggaran BETWEEN 2020 AND 2100),
  perihal VARCHAR(255) NOT NULL,
  instansi_pengusul VARCHAR(180) NOT NULL,
  nama_peserta VARCHAR(150) NOT NULL,
  nip_peserta CHAR(18) NOT NULL CHECK (nip_peserta ~ '^[0-9]{18}$'),
  jabatan_peserta VARCHAR(150) NOT NULL,
  kategori_id UUID NOT NULL REFERENCES kategori(id) ON DELETE RESTRICT,
  negara_mitra_id UUID NOT NULL REFERENCES negara_mitra(id) ON DELETE RESTRICT,
  pdf_original_name VARCHAR(255) NOT NULL,
  pdf_storage_key VARCHAR(120) NOT NULL,
  pdf_size_bytes INT NOT NULL CHECK (pdf_size_bytes BETWEEN 1 AND 10485760),
  pdf_sha256 CHAR(64) NOT NULL,
  pdf_version INT NOT NULL DEFAULT 1,
  status_alur VARCHAR(30) NOT NULL CHECK (status_alur IN (
    'TERDAFTAR', 'PERLU_REVISI', 'TERVERIFIKASI',
    'DISPOSISI_BARU', 'DISPOSISI_DIPROSES', 'DISAHKAN',
    'DITOLAK', 'DIBATALKAN'
  )),
  checklist_syarat JSONB NOT NULL DEFAULT '{
    "surat_pengantar_kl": false,
    "sk_nip_asn": false,
    "loa_undangan_donor": false,
    "sertifikat_bahasa": false,
    "surat_tugas_belajar": false
  }'::jsonb,
  verifikator_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  catatan_verifikasi_internal TEXT,
  catatan_revisi_publik TEXT,
  verified_at TIMESTAMPTZ,
  disposisi_status VARCHAR(20) NOT NULL DEFAULT 'BELUM'
    CHECK (disposisi_status IN ('BELUM', 'BARU', 'DIPROSES', 'SELESAI')),
  pic_user_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  instruksi_disposisi TEXT,
  pimpinan_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  disposed_at TIMESTAMPTZ,
  pengesahan_nomor VARCHAR(100) UNIQUE,
  pengesahan_digest_sha256 CHAR(64),
  pengesahan_mode VARCHAR(30) DEFAULT 'OFFLINE_SIMULATION',
  endorsed_at TIMESTAMPTZ,
  alasan_terminal TEXT,
  terminal_from_status VARCHAR(30),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  row_version INT NOT NULL DEFAULT 1,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks Unik MOV-3 (Zero Duplicate Data Policy)
CREATE UNIQUE INDEX IF NOT EXISTS uq_nominasi_surat_nip_aktif
  ON nominasi (nomor_surat_norm, nip_peserta)
  WHERE deleted_at IS NULL AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN');

CREATE UNIQUE INDEX IF NOT EXISTS uq_nominasi_nip_kategori_tahun_aktif
  ON nominasi (nip_peserta, kategori_id, tahun_anggaran)
  WHERE deleted_at IS NULL AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN');

-- Indeks Pencarian MOV-2 (< 1 Menit) & Pengelompokan MOV-1
CREATE INDEX IF NOT EXISTS idx_nominasi_instansi ON nominasi (instansi_pengusul) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_nominasi_status ON nominasi (status_alur, disposisi_status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_nominasi_surat_lower ON nominasi (LOWER(nomor_surat)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_nominasi_peserta_lower ON nominasi (LOWER(nama_peserta)) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_nominasi_nip ON nominasi (nip_peserta) WHERE deleted_at IS NULL;

-- 6. log_aktivitas (Append-Only Audit Trail)
CREATE TABLE IF NOT EXISTS log_aktivitas (
  id BIGSERIAL PRIMARY KEY,
  correlation_id UUID NOT NULL,
  actor_id UUID REFERENCES users(id) ON DELETE RESTRICT,
  actor_role VARCHAR(20) NOT NULL,
  action VARCHAR(60) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(80) NOT NULL,
  summary TEXT NOT NULL,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'log_aktivitas bersifat append-only dan tidak dapat diubah atau dihapus';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_log_aktivitas_immutable ON log_aktivitas;
CREATE TRIGGER trg_log_aktivitas_immutable
  BEFORE UPDATE OR DELETE ON log_aktivitas
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Tabel Infrastruktur: user_sessions (pembatalan sesi nyata saat Keluar)
CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  expires_at TIMESTAMPTZ NOT NULL,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
