-- SINOBEL Migration 005: Alumni database, Notifications, and Peserta self-service workflow

-- 1. Link self-service PESERTA nominations & category-specific dynamic metadata
ALTER TABLE nominasi
  ADD COLUMN IF NOT EXISTS peserta_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS data_tambahan_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Strict rule for self-service PESERTA: max 1 scholarship category per tahun_anggaran,
-- and DITOLAK remains locked (only DIBATALKAN or soft-deleted releases the slot).
CREATE UNIQUE INDEX IF NOT EXISTS uq_nominasi_peserta_tahun_terkunci
  ON nominasi (peserta_user_id, tahun_anggaran)
  WHERE deleted_at IS NULL
    AND peserta_user_id IS NOT NULL
    AND status_alur <> 'DIBATALKAN';

-- 2. Database Alumni (managed by ADMIN, viewable & filterable by VERIFIKATOR and ADMIN;
--    no raw 18-digit NIP stored to uphold UU PDP No. 27/2022)
CREATE TABLE IF NOT EXISTS alumni (
  id UUID PRIMARY KEY,
  nama_lengkap VARCHAR(150) NOT NULL,
  instansi VARCHAR(180) NOT NULL,
  kategori_id UUID REFERENCES kategori(id) ON DELETE SET NULL,
  negara_mitra_id UUID REFERENCES negara_mitra(id) ON DELETE SET NULL,
  kampus_lembaga VARCHAR(180) NOT NULL,
  tahun_lulus INT NOT NULL CHECK (tahun_lulus BETWEEN 1990 AND 2100),
  ringkasan_capaian TEXT NOT NULL,
  tampil_publik BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alumni_tahun_lulus ON alumni (tahun_lulus DESC);
CREATE INDEX IF NOT EXISTS idx_alumni_publik ON alumni (tampil_publik, tahun_lulus DESC);

-- 3. Notifications across all roles (scoped per user_id so each user has independent read state)
CREATE TABLE IF NOT EXISTS notifikasi (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (category IN (
    'PENGAJUAN', 'VERIFIKASI', 'REVISI', 'DISPOSISI', 'PENGESAHAN', 'PENOLAKAN', 'SISTEM'
  )),
  link_path VARCHAR(160),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifikasi_user_created ON notifikasi (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifikasi_user_unread ON notifikasi (user_id) WHERE is_read = FALSE;
