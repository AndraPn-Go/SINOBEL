-- SINOBEL Migration 002: Add PESERTA role and update roles.code CHECK constraint

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'roles'::regclass
      AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE roles DROP CONSTRAINT IF EXISTS %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE roles
  ADD CONSTRAINT roles_code_check
  CHECK (code IN ('ADMIN', 'VERIFIKATOR', 'PIMPINAN', 'PESERTA'));

INSERT INTO roles (code, name, description)
VALUES (
  'PESERTA',
  'Peserta / ASN Pengusul',
  'Akun peserta ASN yang mendaftar dan masuk melalui portal peserta SINOBEL.'
)
ON CONFLICT (code) DO NOTHING;
