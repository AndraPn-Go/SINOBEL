-- SINOBEL Migration 003: Support email-based PESERTA accounts with nullable NIP

ALTER TABLE users
  ALTER COLUMN username TYPE VARCHAR(160);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email VARCHAR(160) UNIQUE;

ALTER TABLE users
  ALTER COLUMN nip_petugas DROP NOT NULL;
