# SINOBEL Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build SINOBEL, a 100% offline local web application for Biro KTLN Kemensetneg RI overseas ASN scholarship nomination, 5-item verification, leadership disposition, Stage 04 simulated endorsement, and UU PDP-compliant 4-stage public tracking.

**Architecture:** Three-tier monorepo with `shared/` domain/FSM/privacy modules, an Express + TypeScript REST API (`server/`) using a Dual-Adapter PostgreSQL layer (`pg` for PostgreSQL 18.6 with automatic `@electric-sql/pglite` fallback, Opsi C) plus disk-isolated PDF storage (`./data/uploads/`), and a zero-CDN React 18 + Vite + Tailwind CSS frontend (`src/`) split into `PublicLayout` and `InternalLayout`.

**Tech Stack:** Node.js v24.11.1, TypeScript, Express, Zod, Multer, `pg`, `@electric-sql/pglite`, React 18, React Router, Tailwind CSS, Lucide Icons, `@fontsource/public-sans`, `@fontsource/plus-jakarta-sans`, Vitest, Supertest.

**Spec:** [docs/designs/sinobel.md](../../designs/sinobel.md)

## Global Constraints

- Target runtime: Windows 11 local machine (`localhost`), Node.js v24.11.1, npm 11.6.2, Dual-Adapter `pg` (PostgreSQL 18.6) with automatic `@electric-sql/pglite` fallback, zero Docker required.
- 100% offline frontend: bundle all fonts (`@fontsource/public-sans`, `@fontsource/plus-jakarta-sans`), icons, and assets locally; zero external CDN requests.
- Navigation aligns strictly to the 8 MPSI menus (`Beranda`, `Masuk`, `Dashboard`, `Manajemen Nominasi`, `Kategori`, `Negara Mitra`, `Tentang`, `Keluar`) with contextual `Masuk`/`Keluar` swap and Admin-only `/app/pengguna` user management.
- Strict 3-role internal RBAC (`ADMIN`, `VERIFIKATOR`, `PIMPINAN`) using `HttpOnly; SameSite=Lax` server-backed sessions (`user_sessions`, 60 min idle / 8 hr absolute TTL), `crypto.scrypt` + `crypto.timingSafeEqual` password hashing, and NO header role-switcher.
- Domain purity: only 6 overseas ASN scholarship/technical-training schemes (`Beasiswa Magister Bilateral`, `Beasiswa Doktoral Bilateral`, `Beasiswa Multilateral`, `Short Course & Pelatihan Teknis`, `Fellowship & Riset Internasional`, `Pelatihan Kepemimpinan Global`); zero MoU or grant categories.
- UU PDP No. 27/2022 compliance: `maskNipPublic` and `maskNipOfficer` mask the first 14 digits (`**************XXXX`); public tracker requires exact composite `nomor_surat` + `nip_last4`, returns uniform `404 Data tidak ditemukan`, rate-limits at 15 req/min/IP, and raw 18-digit NIP/passwords never appear in logs.
- PDF uploads: 1 bundled PDF <= 10 MB (`10485760` bytes), verified via `%PDF-` magic bytes, stored outside webroot as `<uuid>.pdf` with `sha256`, served only via authenticated RBAC route with `X-Content-Type-Options: nosniff`.
- MOV-1 CSV export: UTF-8 BOM (`\uFEFF`), neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r` against CSV formula injection, preserves 18-digit/masked NIP cleanly in Excel, logs `CSV_EXPORTED`.
- MOV-2 search telemetry: PostgreSQL indexed queries returning `X-Query-Time-Ms` header (< 60,000 ms) and warning logs if > 500 ms.
- MOV-3 Zero Duplicate Policy: DB partial unique indexes on `(nomor_surat_norm, nip_peserta)` and `(nip_peserta, kategori_id, tahun_anggaran)` where `deleted_at IS NULL AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN')`, returning `409` and logging `DUPLICATE_BLOCKED`.
- Stage 04 (`DISAHKAN`): explicitly labeled `OFFLINE_SIMULATION` (*Simulasi Pengesahan Elektronik Lokal — Pra-Integrasi BSrE-BSSN*), `PIMPINAN`-only with password re-confirmation and SHA-256 integrity digest stored in append-only `log_aktivitas` (protected by `BEFORE UPDATE OR DELETE` trigger).
- All seeded/test data uses anonymized dummy records; 47 Black Box test cases mapped across `tests/blackbox/01_*.test.ts` through `07_*.test.ts`.

## Review Focus

1. **Orphan uploaded PDF cleanup on DB failure:** When `POST /api/nominasi` or `PUT /api/nominasi/:id` fails with MOV-3 `23505` duplicate or unconfirmed `409 SOFT_DUPLICATE_WARNING`, the newly written `<uuid>.pdf` on disk must be deleted immediately; pinned to Task 5 (`06_anti_duplikasi_mov3.test.ts` & orphan cleanup assertion).
2. **Optimistic lock conflict (`row_version`):** Concurrent `PUT /api/nominasi/:id`, `PATCH /verify`, or `PATCH /dispose` with a stale `row_version` must return `409 VERSION_CONFLICT` without overwriting newer changes; pinned to Task 5 & Task 6 (`04_nominasi_pdf_workflow.test.ts`).
3. **CSV formula injection neutralization:** User-supplied `perihal`, `nama_peserta`, or `instansi_pengusul` starting with `=`, `+`, `-`, `@`, `\t`, or `\r` must be escaped in `GET /api/nominasi/export-csv` alongside UTF-8 BOM; pinned to Task 6 & Task 7 (`07_filter_pencarian_csv_tracker.test.ts`).
4. **Public tracker precedence & soft-delete hiding:** `POST /api/public/track` must return `404 Data tidak ditemukan` for soft-deleted (`deleted_at IS NOT NULL`) records and prioritize active resubmissions over prior `DITOLAK` entries on the same `(nomor_surat_norm, nip_peserta)`; pinned to Task 7 (`07_filter_pencarian_csv_tracker.test.ts`).
5. **Immediate session invalidation on logout:** After `POST /api/auth/logout`, replaying the same session cookie on `GET /api/auth/me` or protected routes must fail with `401`; pinned to Task 3 (`02_auth_rbac_logout.test.ts`).

---

### Task 1: Project Configuration & Shared Domain Modules

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.server.json`, `vite.config.ts`, `tailwind.config.ts`, `postcss.config.js`, `.env.example`, `.gitignore`
- Create: `shared/constants.ts`, `shared/privacy.ts`, `shared/fsm.ts`, `shared/types.ts`
- Test: `tests/unit/shared.test.ts`

**Interfaces:**
- Consumes: none (root foundation)
- Produces:
  - `shared/constants.ts`: `STANDARD_AGENCIES`, `SCHOLARSHIP_CATEGORIES`, `CHECKLIST_KEYS`, `STATUS_ALUR`, `DISPOSISI_STATUS`, `ROLE_CODES`
  - `shared/privacy.ts`: `maskNipPublic(nip: string): string`, `maskNipOfficer(nip: string): string`, `scrubSensitiveText(text: string): string`, `normalizeNomorSurat(raw: string): string`
  - `shared/fsm.ts`: `canTransition(from: StatusAlur, to: StatusAlur, role: RoleCode): boolean`, `projectPublicStages(record: PublicStageInput): PublicStageResult`
  - `shared/types.ts`: `RoleCode`, `StatusAlur`, `DisposisiStatus`, `ChecklistSyarat`, `ApiErrorEnvelope`, `NominasiDTO`, `PublicTrackDTO`, `DashboardStatsDTO`, `AuditLogDTO`

- [ ] **Step 1: Scaffold config files (`package.json`, `tsconfig*.json`, `vite.config.ts`, `tailwind.config.ts`, `postcss.config.js`, `.env.example`, `.gitignore`) and install npm dependencies**

  Define scripts `dev`, `dev:server`, `dev:client`, `build`, `typecheck`, `test`, `test:unit`, `test:blackbox`, `db:migrate`, `db:seed`, `db:reset`. Configure Vite proxy `/api` -> `http://127.0.0.1:4000`. Run `npm install` and confirm `node_modules/` installs cleanly.

- [ ] **Step 2: Write the failing unit tests in `tests/unit/shared.test.ts`**

  ```ts
  describe('shared privacy & fsm', () => {
    it('masks first 14 digits of 18-digit NIP', () => {
      expect(maskNipPublic('199103152019031003')).toBe('**************1003');
      expect(maskNipOfficer('198801012015021001')).toBe('**************1001');
    });
    it('normalizes nomor_surat case, edges, and repeated spaces', () => {
      expect(normalizeNomorSurat('  b-104 / ktln / setneg / 2026  ')).toBe('B-104 / KTLN / SETNEG / 2026');
    });
    it('scrubs 18-digit NIPs from log text', () => {
      expect(scrubSensitiveText('Gagal simpan NIP 199103152019031003')).not.toContain('199103152019031003');
    });
    it('enforces Separation of Duties in canTransition and projects 4 stages', () => {
      expect(canTransition('TERDAFTAR', 'TERVERIFIKASI', 'VERIFIKATOR')).toBe(true);
      expect(canTransition('TERDAFTAR', 'TERVERIFIKASI', 'ADMIN')).toBe(false);
      expect(canTransition('TERDAFTAR', 'DITOLAK', 'VERIFIKATOR')).toBe(false);
      expect(canTransition('DISPOSISI_DIPROSES', 'DISAHKAN', 'PIMPINAN')).toBe(true);
      expect(canTransition('DISAHKAN', 'DIBATALKAN', 'ADMIN')).toBe(false);
      expect(projectPublicStages({ status_alur: 'DISAHKAN', disposisi_status: 'SELESAI', catatan_revisi_publik: null, alasan_terminal: null, terminal_from_status: null, pengesahan_nomor: 'BSRE-SIM-2026-000001' }).currentStage).toBe(4);
    });
  });
  ```

- [ ] **Step 3: Run test to verify it fails**

  Run: `npx vitest run tests/unit/shared.test.ts`
  Expected: FAIL (`Cannot find module '../../shared/privacy'`)

- [ ] **Step 4: Implement `shared/constants.ts`, `shared/types.ts`, `shared/privacy.ts`, and `shared/fsm.ts`**

  Implement exact enum constants, DTO interfaces, 14-digit masking, whitespace/uppercase normalization, regex scrubbing (`/\b\d{18}\b/g`), strict FSM transition map matching `docs/designs/sinobel.md` Section 3, and deterministic 4-stage projection.

- [ ] **Step 5: Run tests and typecheck to verify they pass**

  Run: `npx vitest run tests/unit/shared.test.ts` and `npm run typecheck`
  Expected: PASS (all unit tests green, 0 TypeScript errors)

- [ ] **Step 6: Commit**

  Run: `git add package.json tsconfig*.json vite.config.ts tailwind.config.ts postcss.config.js .env.example .gitignore shared tests/unit/shared.test.ts && git commit -m "feat: add project config and shared SINOBEL domain modules"`

---

### Task 2: Dual-Adapter Database Engine, Pure SQL Migration, Core Security Services, & Seeding

**Files:**
- Create: `server/config.ts`, `server/db/adapter.ts`, `server/db/migrations/001_init.sql`, `server/db/migrate.ts`, `server/db/seed.ts`, `server/db/reset.ts`
- Create: `server/services/password.ts`, `server/services/audit.ts`
- Test: `tests/unit/db_adapter_audit.test.ts`

**Interfaces:**
- Consumes: `shared/constants.ts`, `shared/privacy.ts`, `shared/types.ts`
- Produces:
  - `server/config.ts`: `loadConfig(): AppConfig`
  - `server/db/adapter.ts`: `DbAdapter` (`driver: 'pg' | 'pglite'`, `query<T>(sql, params?)`, `transaction<T>(fn)`, `healthCheck()`, `close()`), `createDbAdapter(config: AppConfig): Promise<DbAdapter>`
  - `server/db/migrate.ts`: `runMigrations(db: DbAdapter): Promise<void>`
  - `server/db/seed.ts`: `seedDatabase(db: DbAdapter, uploadDir: string): Promise<void>`
  - `server/db/reset.ts`: `resetDatabase(db: DbAdapter, uploadDir: string): Promise<void>`
  - `server/services/password.ts`: `hashPassword(plain: string): string`, `verifyPassword(plain: string, stored: string): boolean`
  - `server/services/audit.ts`: `recordAuditLog(tx: DbExecutor, entry: AuditEntryInput): Promise<void>`

- [ ] **Step 1: Write the failing unit tests in `tests/unit/db_adapter_audit.test.ts`**

  ```ts
  describe('Dual-Adapter, migration, seed, and append-only audit', () => {
    it('falls back to PGlite when DATABASE_URL is empty, applies 001_init.sql, and seeds 6 categories + dummy PDFs', async () => {
      // createDbAdapter with PGlite temp dir -> runMigrations -> seedDatabase
      // assert 6 tables + user_sessions exist, 6 pure scholarship categories, >=10 agencies, sample PDFs exist on disk with %PDF- header
    });
    it('blocks UPDATE and DELETE on log_aktivitas via PostgreSQL trigger', async () => {
      // recordAuditLog -> expect UPDATE log_aktivitas SET summary='x' and DELETE FROM log_aktivitas to reject
    });
    it('hashes and verifies passwords using crypto.scrypt + timingSafeEqual', () => {
      const h = hashPassword('AdminKTLN!2026');
      expect(verifyPassword('AdminKTLN!2026', h)).toBe(true);
      expect(verifyPassword('salah', h)).toBe(false);
    });
  });
  ```

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/unit/db_adapter_audit.test.ts`
  Expected: FAIL (`Cannot find module '../../server/db/adapter'`)

- [ ] **Step 3: Implement `server/config.ts`, `server/db/adapter.ts`, `001_init.sql`, `migrate.ts`, `seed.ts`, `reset.ts`, `password.ts`, `audit.ts`**

  In `001_init.sql`, copy the exact DDL from `docs/designs/sinobel.md` Section 2 (including `alasan_terminal`, `terminal_from_status`, `uq_nominasi_surat_nip_aktif`, `uq_nominasi_nip_kategori_tahun_aktif`, search indexes, `trg_log_aktivitas_immutable`, and `user_sessions`). In `seed.ts`, generate deterministic anonymized data: 3 roles, 4 seeded users (`admin`, `verifikator1`, `verifikator2`, `pimpinan`), 6 pure scholarship `kategori` rows, 8 `negara_mitra` rows (`BILATERAL` & `MULTILATERAL`), 12 `nominasi` rows spanning `TERDAFTAR`, `PERLU_REVISI`, `TERVERIFIKASI`, `DISPOSISI_BARU`, `DISPOSISI_DIPROSES`, `DISAHKAN`, `DITOLAK` across multiple ministries, real minimal `%PDF-1.4` files in `uploadDir` matching `pdf_sha256`, and initial `log_aktivitas` entries.

- [ ] **Step 4: Run tests and CLI DB bootstrap check**

  Run: `npx vitest run tests/unit/db_adapter_audit.test.ts` and `npm run db:reset`
  Expected: PASS on unit tests; `db:reset` completes with `driver: pglite` (or `pg` if `DATABASE_URL` configured) and exits 0.

- [ ] **Step 5: Commit**

  Run: `git add server/config.ts server/db server/services/password.ts server/services/audit.ts tests/unit/db_adapter_audit.test.ts && git commit -m "feat: add Dual-Adapter PostgreSQL/PGlite layer, migrations, and seed"`

---

### Task 3: Express App Factory, Auth Sessions, RBAC Middleware, Health, & Audit Logs API

**Files:**
- Create: `server/middleware/security.ts`, `server/middleware/auth.ts`, `server/routes/health.ts`, `server/routes/auth.ts`, `server/routes/auditLogs.ts`, `server/app.ts`, `server/index.ts`
- Test: `tests/blackbox/02_auth_rbac_logout.test.ts` (7 Black Box cases: Login 5 + Logout 2)

**Interfaces:**
- Consumes: `server/db/adapter.ts`, `server/services/password.ts`, `server/services/audit.ts`, `shared/privacy.ts`
- Produces:
  - `server/middleware/auth.ts`: `requireAuth`, `requireRole(roles: RoleCode[])`
  - `server/middleware/security.ts`: `correlationId`, `queryTimer`, `createRateLimiter`, `errorHandler`
  - `server/app.ts`: `createApp(db: DbAdapter, config: AppConfig): Express`

- [ ] **Step 1: Write the 7 failing Black Box tests in `tests/blackbox/02_auth_rbac_logout.test.ts`**

  Cover exact MPSI Tabel 4.7 cases:
  1. Login sukses `ADMIN` -> sets `HttpOnly; SameSite=Lax` cookie, returns `role: 'ADMIN'` and `nip_petugas_masked`.
  2. Login sukses `VERIFIKATOR` -> returns `role: 'VERIFIKATOR'`.
  3. Login sukses `PIMPINAN` -> returns `role: 'PIMPINAN'`.
  4. Login ditolak sandi salah / username tidak dikenal -> HTTP `401`, error envelope, logged as `AUTH_FAILED` without raw password.
  5. Akses route internal tanpa cookie -> HTTP `401`; akses route khusus `ADMIN` memakai cookie `VERIFIKATOR` -> HTTP `403` (later extended in Task 4).
  6. Logout (`POST /api/auth/logout`) -> sets `revoked_at`, clears cookie, returns `200`.
  7. Replay cookie lama pasca logout pada `GET /api/auth/me` -> HTTP `401` (Review Focus #5).

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/blackbox/02_auth_rbac_logout.test.ts`
  Expected: FAIL (`Cannot find module '../../server/app'`)

- [ ] **Step 3: Implement middleware, routes (`health`, `auth`, `auditLogs`), `app.ts`, and `index.ts`**

  Implement `GET /api/health` (DB health + migration version + R/W check on `UPLOAD_DIR`), `POST /api/auth/login` (scrypt check -> random 32-byte token hashed SHA-256 into `user_sessions`), `POST /api/auth/logout`, `GET /api/auth/me` (sliding idle expiry 60 min + absolute 8 hr cap), `GET /api/audit-logs` (`ADMIN` & `PIMPINAN` only), and centralized `errorHandler` mapping PG `23505` -> `409`, `LIMIT_FILE_SIZE` -> `413`, Zod -> `422`.

- [ ] **Step 4: Run test to verify all 7 cases pass**

  Run: `npx vitest run tests/blackbox/02_auth_rbac_logout.test.ts`
  Expected: PASS (7/7 cases)

- [ ] **Step 5: Commit**

  Run: `git add server/middleware server/routes/health.ts server/routes/auth.ts server/routes/auditLogs.ts server/app.ts server/index.ts tests/blackbox/02_auth_rbac_logout.test.ts && git commit -m "feat: add auth sessions, RBAC middleware, health, and audit log endpoints"`

---

### Task 4: Master Data (`Kategori`, `Negara Mitra`) & Internal User Management

**Files:**
- Create: `server/routes/kategori.ts`, `server/routes/negaraMitra.ts`, `server/routes/users.ts`
- Modify: `server/app.ts` (mount `/api/kategori`, `/api/negara-mitra`, `/api/users`)
- Test: `tests/blackbox/05_kategori_negara_users.test.ts` (9 Black Box cases: Kategori 4 + Negara Mitra 5, plus Admin SoD & last-admin guards)

**Interfaces:**
- Consumes: `server/middleware/auth.ts`, `shared/constants.ts`, `shared/privacy.ts`
- Produces: `GET/POST/PUT /api/kategori`, `GET/POST/PUT /api/negara-mitra`, `GET /api/users/pic-options`, `GET/POST/PUT/PATCH /api/users`

- [ ] **Step 1: Write the 9 failing Black Box tests in `tests/blackbox/05_kategori_negara_users.test.ts`**

  Cover:
  - Kategori (4 cases): list all 6 pure scholarship categories (read by all 3 roles), create new valid scholarship category (`ADMIN`), update `kuota_tahunan`/toggle `is_active` (`ADMIN`), reject non-scholarship `jenis_dokumen` (`422`) and reject write by `VERIFIKATOR`/`PIMPINAN` (`403`).
  - Negara Mitra (5 cases): list & filter `BILATERAL`/`MULTILATERAL`, create partner country (`ADMIN`), update partner details & toggle `is_active` (`ADMIN`), reject write by `VERIFIKATOR`/`PIMPINAN` (`403`), plus `GET /api/users/pic-options` (allowed for `PIMPINAN`/`ADMIN`, returns `{ id, full_name, jabatan }` without passwords/raw NIP; `GET/POST /api/users` restricted to `ADMIN`, blocks self-deactivation/demotion and last active `ADMIN` deactivation with `409`).

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/blackbox/05_kategori_negara_users.test.ts`
  Expected: FAIL (`404 Not Found` on `/api/kategori`, `/api/negara-mitra`, `/api/users`)

- [ ] **Step 3: Implement `server/routes/kategori.ts`, `server/routes/negaraMitra.ts`, `server/routes/users.ts`, and mount in `server/app.ts`**

  Enforce strict Zod validation (`SCHOLARSHIP_CATEGORIES`, `BILATERAL`/`MULTILATERAL`, 18-digit `nip_petugas`), `recordAuditLog` on all mutations, `GET /api/users` returning raw `nip_petugas` strictly for `ADMIN`, and `GET /api/users/pic-options` returning only active `VERIFIKATOR` users.

- [ ] **Step 4: Run test to verify all 9 cases pass**

  Run: `npx vitest run tests/blackbox/05_kategori_negara_users.test.ts`
  Expected: PASS (9/9 cases)

- [ ] **Step 5: Commit**

  Run: `git add server/routes/kategori.ts server/routes/negaraMitra.ts server/routes/users.ts server/app.ts tests/blackbox/05_kategori_negara_users.test.ts && git commit -m "feat: add Kategori, Negara Mitra, and Admin user management APIs"`

---

### Task 5: Nominasi CRUD, Safe PDF Storage Pipeline, & MOV-3 Zero Duplicate Engine

**Files:**
- Create: `server/services/pdfStorage.ts`, `server/routes/nominasi.ts`
- Modify: `server/app.ts` (mount `/api/nominasi`)
- Test: `tests/blackbox/06_anti_duplikasi_mov3.test.ts` (8 Black Box cases)

**Interfaces:**
- Consumes: `server/db/adapter.ts`, `server/middleware/auth.ts`, `server/services/audit.ts`, `shared/privacy.ts`
- Produces: `POST /api/nominasi/check-duplicate`, `GET /api/nominasi`, `POST /api/nominasi`, `GET /api/nominasi/:id`, `PUT /api/nominasi/:id`, `DELETE /api/nominasi/:id`, `GET /api/nominasi/:id/pdf`

- [ ] **Step 1: Write the 8 failing Black Box tests in `tests/blackbox/06_anti_duplikasi_mov3.test.ts`**

  Cover exact MOV-3 & Review Focus #1/#2 cases:
  1. Block duplicate `(normalized_nomor_surat, nip_peserta)` -> `409 DUPLICATE_SURAT_NIP`, increments `DUPLICATE_BLOCKED` in `log_aktivitas`, and deletes uploaded temp PDF (orphan cleanup).
  2. Allow collective cover letter: same `nomor_surat` with a **different** 18-digit `nip_peserta` -> `201`.
  3. Block active duplicate `(nip_peserta, kategori_id, tahun_anggaran)` -> `409 DUPLICATE_NIP_PROGRAM_YEAR`, deletes uploaded temp PDF.
  4. Allow re-submission of `(nip_peserta, kategori_id, tahun_anggaran)` after prior record is `DITOLAK` or `DIBATALKAN` (`DELETE` by Admin) -> `201`.
  5. Allow in-place `PUT /api/nominasi/:id` on `PERLU_REVISI` (increments `pdf_version`, resets `checklist_syarat` to all `false`, swaps old PDF after commit) -> `200`, without triggering duplicate error.
  6. Block `PUT /api/nominasi/:id` when `status_alur` is `TERVERIFIKASI` or `DISAHKAN` -> `409`, and block stale `row_version` -> `409 VERSION_CONFLICT`.
  7. Soft-duplicate handshake: `POST /api/nominasi/check-duplicate` detects same `(nama_peserta, instansi_pengusul, tahun_anggaran)` on a different NIP; `POST /api/nominasi` without `confirm_soft_duplicate=true` returns `409 SOFT_DUPLICATE_WARNING` (does NOT increment `DUPLICATE_BLOCKED`, cleans up temp PDF); with `confirm_soft_duplicate=true` succeeds (`201`) and logs `SOFT_DUPLICATE_OVERRIDDEN`.
  8. Reject `POST /api/nominasi` by `ADMIN` or `PIMPINAN` (`403`), and reject `DELETE /api/nominasi/:id` on `DISAHKAN` (`409 IMMUTABLE_RECORD`) or by non-Admin (`403`).

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/blackbox/06_anti_duplikasi_mov3.test.ts`
  Expected: FAIL (`404 Not Found` on `/api/nominasi`)

- [ ] **Step 3: Implement `server/services/pdfStorage.ts` and `server/routes/nominasi.ts`**

  In `pdfStorage.ts`, configure `multer` disk/temp handling capped at `10 * 1024 * 1024` bytes, verify `%PDF-` first 5 magic bytes (`422` if invalid), compute SHA-256, store as `<uuid>.pdf` in `UPLOAD_DIR`, and wrap DB writes so any catch block deletes the newly stored file. Enforce `ADMIN`-only raw `nip_peserta` omission vs `VERIFIKATOR` edit detail raw `nip_peserta` per `docs/designs/sinobel.md` Section 6.

- [ ] **Step 4: Run test to verify all 8 cases pass**

  Run: `npx vitest run tests/blackbox/06_anti_duplikasi_mov3.test.ts`
  Expected: PASS (8/8 cases)

- [ ] **Step 5: Commit**

  Run: `git add server/services/pdfStorage.ts server/routes/nominasi.ts server/app.ts tests/blackbox/06_anti_duplikasi_mov3.test.ts && git commit -m "feat: add Nominasi CRUD, safe PDF upload pipeline, and MOV-3 duplicate engine"`

---

### Task 6: Verification Checklist, Disposition + PIC, Stage 04 `EndorsementService`, & Safe CSV Export (MOV-1)

**Files:**
- Create: `server/services/endorsement.ts`, `server/services/csvExport.ts`
- Modify: `server/routes/nominasi.ts` (add `PATCH /:id/verify`, `PATCH /:id/dispose`, `POST /:id/endorse`, `GET /export-csv`)
- Test: `tests/blackbox/04_nominasi_pdf_workflow.test.ts` (8 Black Box cases)

**Interfaces:**
- Consumes: `shared/fsm.ts`, `shared/privacy.ts`, `server/services/password.ts`, `server/services/audit.ts`
- Produces:
  - `server/services/endorsement.ts`: `EndorsementService` (`issueEndorsement(nomination, pimpinanUser)` returning `{ pengesahan_nomor, pengesahan_digest_sha256, pengesahan_mode: 'OFFLINE_SIMULATION', endorsed_at }`)
  - `server/services/csvExport.ts`: `buildAgencyCsv(rows): string`

- [ ] **Step 1: Write the 8 failing Black Box tests in `tests/blackbox/04_nominasi_pdf_workflow.test.ts`**

  Cover:
  1. Valid metadata + PDF upload (`VERIFIKATOR`) & authenticated PDF stream (`GET /api/nominasi/:id/pdf` returns `200`, `application/pdf`, `X-Content-Type-Options: nosniff`; unauthenticated returns `401`).
  2. Reject oversized PDF (> 10 MB -> `413`) and fake `.pdf` without `%PDF-` magic bytes (`422`).
  3. Verifikasi Tab 2 (`PATCH /:id/verify`): `PERLU_REVISI` requires non-empty `catatan_revisi_publik`; `TERVERIFIKASI` rejects unless all 5 `checklist_syarat` keys are `true` (`422`); blocked for `ADMIN` & `PIMPINAN` (`403`).
  4. Disposisi Tab 3 (`PATCH /:id/dispose`): `PIMPINAN` assigns valid active `VERIFIKATOR` PIC + `instruksi_disposisi` (`TERVERIFIKASI -> DISPOSISI_BARU`); non-assigned `VERIFIKATOR` gets `403`, assigned `pic_user_id` can move `BARU -> DIPROSES -> SELESAI`.
  5. `PIMPINAN` can execute `RETURN_TO_REVISION` from `DISPOSISI_DIPROSES` (`disposisi_status` resets to `BELUM`, `pic_user_id = NULL`) or `DITOLAK` (`alasan_terminal` + `terminal_from_status` saved).
  6. Stage 04 `POST /:id/endorse`: requires `PIMPINAN` role, `disposisi_status === 'SELESAI'`, and valid `password` re-confirmation (`401` on wrong password); persists `BSRE-SIM-YYYY-XXXXXX`, 64-char SHA-256 digest, `OFFLINE_SIMULATION`, and `log_aktivitas` entry.
  7. Optimistic lock `row_version` mismatch on `/verify` or `/dispose` returns `409 VERSION_CONFLICT`.
  8. `GET /api/nominasi/export-csv` (single agency & all agencies) outputs UTF-8 BOM `\uFEFF`, masks NIP (`**************XXXX`), escapes leading `=`, `+`, `-`, `@` formulas, and writes `CSV_EXPORTED` to `log_aktivitas` (Review Focus #3).

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/blackbox/04_nominasi_pdf_workflow.test.ts`
  Expected: FAIL (`404 Not Found` on `/verify`, `/dispose`, `/endorse`, `/export-csv`)

- [ ] **Step 3: Implement `endorsement.ts`, `csvExport.ts`, and workflow endpoints in `server/routes/nominasi.ts`**

  Ensure `/verify`, `/dispose`, `/endorse`, and `/export-csv` run DB state updates + `recordAuditLog` atomically inside `db.transaction`.

- [ ] **Step 4: Run test to verify all 8 cases pass**

  Run: `npx vitest run tests/blackbox/04_nominasi_pdf_workflow.test.ts`
  Expected: PASS (8/8 cases)

- [ ] **Step 5: Commit**

  Run: `git add server/services/endorsement.ts server/services/csvExport.ts server/routes/nominasi.ts tests/blackbox/04_nominasi_pdf_workflow.test.ts && git commit -m "feat: add 5-item verification, disposition, Stage 04 endorsement, and safe CSV export"`

---

### Task 7: Dashboard Analytics API, MOV-2 Search Telemetry, & Public 4-Stage Tracker

**Files:**
- Create: `server/routes/dashboard.ts`, `server/routes/publicTrack.ts`
- Modify: `server/app.ts` (mount `/api/dashboard` and `/api/public`)
- Test: `tests/blackbox/03_dashboard.test.ts` (4 Black Box cases), `tests/blackbox/07_filter_pencarian_csv_tracker.test.ts` (6 Black Box cases)

**Interfaces:**
- Consumes: `shared/fsm.ts`, `shared/privacy.ts`, `server/middleware/security.ts`
- Produces: `GET /api/dashboard`, `POST /api/public/track`, `GET /api/nominasi/agencies-summary`

- [ ] **Step 1: Write the failing Black Box tests in `tests/blackbox/03_dashboard.test.ts` (4 cases) & `tests/blackbox/07_filter_pencarian_csv_tracker.test.ts` (6 cases)**

  - `03_dashboard.test.ts` (4 cases): total/verified/pending-revision counts, real `DUPLICATE_BLOCKED` count from `log_aktivitas`, 6 pure scholarship category breakdown + 3 disposition strip counts + top 5 partner countries, recent audit logs, and `401` unauthenticated rejection.
  - `07_filter_pencarian_csv_tracker.test.ts` (6 cases):
    1. MOV-2 search/multi-filter (`q`, `instansi`, `negara_mitra_id`, `kategori_id`, `status_alur`, `disposisi_status`, `tahun_anggaran`) returns `X-Query-Time-Ms` < 60000 ms and accurate paginated rows.
    2. Agency grouping summary (`GET /api/nominasi/agencies-summary` or grouped view endpoint) aggregates counts cleanly per standardized agency.
    3. Public tracker valid composite `{ nomor_surat, nip_last4 }` returns 4-stage projection, masked 14-digit NIP (`**************XXXX`), sanitized `catatan_revisi_publik` or Stage 04 `OFFLINE_SIMULATION`, and never leaks raw NIP or `catatan_verifikasi_internal`.
    4. Public tracker excludes soft-deleted rows (`404 Data tidak ditemukan`) and prioritizes active resubmissions over earlier `DITOLAK` entries (Review Focus #4).
    5. Public tracker returns uniform `404 Data tidak ditemukan` for wrong `nomor_surat` vs wrong `nip_last4`.
    6. Public tracker enforces 15 req/min/IP rate limit (`429`).

- [ ] **Step 2: Run tests to verify they fail**

  Run: `npx vitest run tests/blackbox/03_dashboard.test.ts tests/blackbox/07_filter_pencarian_csv_tracker.test.ts`
  Expected: FAIL (`404 Not Found` on `/api/dashboard` and `/api/public/track`)

- [ ] **Step 3: Implement `server/routes/dashboard.ts`, `server/routes/publicTrack.ts`, agency grouping summary endpoint, and mount in `server/app.ts`**

  Ensure `GET /api/nominasi` sets `X-Query-Time-Ms` from `performance.now()` and logs warnings > 500 ms.

- [ ] **Step 4: Run tests to verify all 10 cases pass**

  Run: `npx vitest run tests/blackbox/03_dashboard.test.ts tests/blackbox/07_filter_pencarian_csv_tracker.test.ts`
  Expected: PASS (10/10 cases)

- [ ] **Step 5: Commit**

  Run: `git add server/routes/dashboard.ts server/routes/publicTrack.ts server/routes/nominasi.ts server/app.ts tests/blackbox/03_dashboard.test.ts tests/blackbox/07_filter_pencarian_csv_tracker.test.ts && git commit -m "feat: add Dashboard analytics, MOV-2 search telemetry, and public 4-stage tracker"`

---

### Task 8: Offline Frontend Foundation & Public Portal Pages (`Beranda`, `Masuk`, `Tentang`)

> **UI Note:** Before writing UI files in Tasks 8–10, load `antislop` + `antislop-ui` + `antislop-copywriting` + `antislop-human` + `antislop-layoutmobile` and apply the user-resolved `antislop` mode (`during` or `after`).

**Files:**
- Create: `index.html`, `src/main.tsx`, `src/index.css`, `src/App.tsx`, `src/lib/api.ts`, `src/context/AuthContext.tsx`
- Create: `src/components/ui/Primitives.tsx`, `src/components/layout/PublicLayout.tsx`, `src/components/layout/InternalLayout.tsx`, `src/components/PublicTrackerCard.tsx`
- Create: `src/pages/PublicBerandaPage.tsx`, `src/pages/LoginPage.tsx`, `src/pages/TentangPage.tsx`
- Test: `tests/blackbox/01_beranda_tentang.test.ts` (5 Black Box cases: Beranda 3 + Tentang 2)

**Interfaces:**
- Consumes: `shared/types.ts`, `shared/constants.ts`, REST `/api/auth/*`, `/api/public/track`, `/api/health`
- Produces: `src/lib/api.ts` (`apiFetch<T>` with `X-Query-Time-Ms`), `src/context/AuthContext.tsx` (`useAuth`), `PublicLayout`, `InternalLayout`, `PublicTrackerCard`

- [ ] **Step 1: Write the 5 failing tests in `tests/blackbox/01_beranda_tentang.test.ts`**

  Using Vitest + React Testing Library (`jsdom`) / API checks:
  1. `PublicBerandaPage` renders official Biro KTLN Kemensetneg RI identity and composite `PublicTrackerCard` without any participant dropdown.
  2. `PublicTrackerCard` submits `{ nomor_surat, nip_last4 }` and renders 4-stage progress + masked `**************XXXX` NIP + explicit Stage 04 `Simulasi Pengesahan Elektronik Lokal`.
  3. `InternalLayout` / `InternalBeranda` enforces 8 contextual MPSI menu links (`Masuk` hidden when authenticated, `Keluar` shown; `Manajemen Pengguna` visible only to `ADMIN`; zero header role-switcher).
  4. `TentangPage` displays Biro KTLN mandate, 4-stage workflow, SPBE/UU PDP No. 27/2022 governance notice, and offline DB status indicator.
  5. `index.html` and CSS import local `@fontsource/public-sans` + `@fontsource/plus-jakarta-sans` with zero `http://`/`https://` CDN URLs.

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/blackbox/01_beranda_tentang.test.ts`
  Expected: FAIL (`Cannot find module '../../src/pages/PublicBerandaPage'`)

- [ ] **Step 3: Implement offline frontend foundation, layouts, UI primitives, `PublicTrackerCard`, `PublicBerandaPage`, `LoginPage`, and `TentangPage`**

  Ensure `LoginPage` uses real username/password authentication (`POST /api/auth/login`) with clean two-column layout (staff login on left, `PublicTrackerCard` on right) and zero one-click SSO backdoor buttons.

- [ ] **Step 4: Run test and Vite build check**

  Run: `npx vitest run tests/blackbox/01_beranda_tentang.test.ts` and `npm run typecheck`
  Expected: PASS (5/5 cases, 0 TS errors)

- [ ] **Step 5: Commit**

  Run: `git add index.html src/main.tsx src/index.css src/App.tsx src/lib src/context src/components/ui src/components/layout src/components/PublicTrackerCard.tsx src/pages/PublicBerandaPage.tsx src/pages/LoginPage.tsx src/pages/TentangPage.tsx tests/blackbox/01_beranda_tentang.test.ts && git commit -m "feat: add offline frontend shell, PublicTrackerCard, Login, and Tentang pages"`

---

### Task 9: Internal Staff Workspace (`Beranda`, `Dashboard`, `Manajemen Nominasi`, Modals)

**Files:**
- Create: `src/pages/InternalBerandaPage.tsx`, `src/pages/DashboardPage.tsx`, `src/pages/ManajemenNominasiPage.tsx`
- Create: `src/components/nominasi/NominasiTableView.tsx`, `src/components/nominasi/AgencyGroupedView.tsx`, `src/components/nominasi/NominasiFormModal.tsx`, `src/components/nominasi/VerifikasiDisposisiModal.tsx`
- Modify: `src/App.tsx` (wire internal staff routes)
- Test: `tests/unit/staff_workspace_ui.test.tsx`

**Interfaces:**
- Consumes: `src/lib/api.ts`, `src/context/AuthContext.tsx`, `shared/constants.ts`, `shared/types.ts`, `/api/dashboard`, `/api/nominasi/*`, `/api/users/pic-options`
- Produces: Complete internal staff workflow components matching all CUJs 1–4.

- [ ] **Step 1: Write failing UI integration tests in `tests/unit/staff_workspace_ui.test.tsx`**

  Verify: (a) `DashboardPage` renders 4 KPI cards (`DUPLICATE_BLOCKED` included), 6 pure scholarship category bars, 3 disposition strips, top 5 partner countries, and recent logs; (b) `NominasiTableView` displays real server `X-Query-Time-Ms` badge and role-gated action buttons (`ADMIN` sees delete, `VERIFIKATOR` sees edit/verify, `PIMPINAN` sees dispose/endorse); (c) `NominasiFormModal` calls `/api/nominasi/check-duplicate` before uploading and handles `409` duplicate messages; (d) `VerifikasiDisposisiModal` renders 3 tabs (`<iframe>` PDF preview, 5-item checklist, PIC + password-confirmed Stage 04 endorsement).

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/unit/staff_workspace_ui.test.tsx`
  Expected: FAIL (`Cannot find module '../../src/pages/DashboardPage'`)

- [ ] **Step 3: Implement `InternalBerandaPage`, `DashboardPage`, `ManajemenNominasiPage`, and the 4 `components/nominasi/*` components**

  Use React Portal for modals so they center in the active viewport, link Tab 2 "Perbarui PDF Revisi" directly to `NominasiFormModal` for `PERLU_REVISI` records, and surface `OFFLINE_SIMULATION` clearly on Stage 04 controls.

- [ ] **Step 4: Run test and typecheck**

  Run: `npx vitest run tests/unit/staff_workspace_ui.test.tsx` and `npm run typecheck`
  Expected: PASS

- [ ] **Step 5: Commit**

  Run: `git add src/pages/InternalBerandaPage.tsx src/pages/DashboardPage.tsx src/pages/ManajemenNominasiPage.tsx src/components/nominasi src/App.tsx tests/unit/staff_workspace_ui.test.tsx && git commit -m "feat: add internal staff workspace, Dashboard, and Manajemen Nominasi workflows"`

---

### Task 10: Admin Pages (`Kategori`, `Negara Mitra`, `Pengguna`) & Final Verification Gate

**Files:**
- Create: `src/pages/KategoriPage.tsx`, `src/pages/NegaraMitraPage.tsx`, `src/pages/UsersAdminPage.tsx`
- Modify: `src/App.tsx` (wire `/app/kategori`, `/app/negara-mitra`, `/app/pengguna`), `README.md` (local setup, `.env`, PG 18.6 & PGlite fallback, demo browser-profile instructions)
- Test: `tests/unit/admin_pages_ui.test.tsx`

**Interfaces:**
- Consumes: `src/lib/api.ts`, `src/context/AuthContext.tsx`, `/api/kategori`, `/api/negara-mitra`, `/api/users`, `/api/audit-logs`
- Produces: Complete 8-menu + Admin user management application ready for offline demo.

- [ ] **Step 1: Write failing UI tests in `tests/unit/admin_pages_ui.test.tsx`**

  Verify: (a) `KategoriPage` & `NegaraMitraPage` show sticky Admin form only for `ADMIN` and display read-only notice for `VERIFIKATOR`/`PIMPINAN`; (b) `UsersAdminPage` restricts access to `ADMIN`, enforces 18-digit NIP validation, and disables self-deactivation button.

- [ ] **Step 2: Run test to verify it fails**

  Run: `npx vitest run tests/unit/admin_pages_ui.test.tsx`
  Expected: FAIL (`Cannot find module '../../src/pages/KategoriPage'`)

- [ ] **Step 3: Implement `KategoriPage`, `NegaraMitraPage`, `UsersAdminPage`, wire routes in `src/App.tsx`, and write `README.md`**

  Document local PostgreSQL 18.6 `.env` configuration, automatic `PGlite` fallback, `npm run db:reset`, and the 3-browser-profile demo workflow for clean live RBAC switching.

- [ ] **Step 4: Run full verification gate**

  1. Run: `npm run typecheck` -> Expected: 0 errors.
  2. Run: `npm run build` -> Expected: clean Vite production bundle in `dist/`, 0 warnings/errors.
  3. Run: `npm run db:reset && npm run db:migrate && npm run db:seed` -> Expected: clean reset & seed on `PGlite` (and test against PostgreSQL 18.6 if local `.env` is configured).
  4. Run: `npm run test:blackbox` -> Expected: **47 of 47 Black Box test cases PASSED (100%)** (`01_beranda_tentang` 5 + `02_auth_rbac_logout` 7 + `03_dashboard` 4 + `04_nominasi_pdf_workflow` 8 + `05_kategori_negara_users` 9 + `06_anti_duplikasi_mov3` 8 + `07_filter_pencarian_csv_tracker` 6 = 47).
  5. Run: `npm test` -> Expected: all unit + Black Box suites PASS.
  6. Offline & browser verification: start local app (`npm run dev`), open Chrome/Edge with DevTools Network tab (offline/no external requests), verify `GET /api/health` returns `ok: true`, and test PDF preview + CSV export.

- [ ] **Step 5: Commit**

  Run: `git add src/pages/KategoriPage.tsx src/pages/NegaraMitraPage.tsx src/pages/UsersAdminPage.tsx src/App.tsx README.md tests/unit/admin_pages_ui.test.tsx && git commit -m "feat: add Admin master/user pages and complete SINOBEL verification"`
