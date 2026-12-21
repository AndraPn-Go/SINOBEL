-- SINOBEL Migration 004: Add WhatsApp number and profile avatar columns to users

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS no_wa VARCHAR(25),
  ADD COLUMN IF NOT EXISTS avatar_storage_key VARCHAR(120),
  ADD COLUMN IF NOT EXISTS avatar_mime VARCHAR(40);
