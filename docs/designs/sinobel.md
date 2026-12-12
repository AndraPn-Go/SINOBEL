# SINOBEL — Sistem Informasi Nominasi dan Verifikasi Beasiswa Luar Negeri

*   **Author:** Andra
*   **Status:** Approved
*   **Date:** 2026-12-12

--------------------------------------------------------------------------------

## Overview

SINOBEL adalah portal web administrasi pemerintahan lokal (`localhost`, berjalan 100% offline untuk demonstrasi dan pengujian Tugas Akhir Mata Kuliah Manajemen Proyek Sistem Informasi Semester 5) bagi Subbag IT Biro Kerja Sama Teknik Luar Negeri (Biro KTLN), Kementerian Sekretariat Negara Republik Indonesia. Sistem ini memusatkan pencatatan nominasi, verifikasi kelengkapan dokumen beasiswa luar negeri ASN, disposisi pimpinan, pelacakan progres baca-saja, serta audit aktivitas ke dalam arsitektur tiga lapis dengan basis data relasional PostgreSQL.

Aplikasi menyelaraskan 8 menu utama sesuai Laporan Akhir MPSI (`Beranda`, `Masuk`, `Dashboard`, `Manajemen Nominasi`, `Kategori`, `Negara Mitra`, `Tentang`, `Keluar`) dengan pemisahan tegas antara *Public Shell* (`Beranda` + Lacak Progres 4 Tahap, `Tentang`, `Masuk`) dan *Internal Authenticated Shell* (termasuk manajemen pengguna internal di dalam ruang kerja `Administrator`). Akses internal dibatasi untuk 3 peran (`Administrator`, `Tim Verifikator / Staf Beasiswa`, `Pimpinan Biro KTLN`) melalui autentikasi sesi server nyata tanpa pengalih peran instan di header, serta dimurnikan 100% pada 6 kategori Beasiswa & Pelatihan Teknis Luar Negeri ASN.

## The Problem

Berdasarkan evaluasi operasional Biro KTLN (*As-Is*) dan audit atas dokumen referensi sebelumnya, terdapat dua masalah utama yang harus diselesaikan oleh rancangan sistem ini:

1.  **Enam *Pain Points* Operasional Biro KTLN (*As-Is*):**
    *   Pencatatan nominasi masih tersebar di buku agenda fisik, Microsoft Excel, dan Google Spreadsheet lokal masing-masing staf.
    *   Terjadi pencatatan ganda peserta maupun penamaan instansi yang tidak seragam antar-file.
    *   Pemisahan dan verifikasi berkas per instansi pengusul setelah penutupan program memakan waktu hingga 5 hari kerja.
    *   Pencarian satu berkas arsip fisik membutuhkan 15–30 menit.
    *   Tidak tersedia jejak audit (*audit trail*) atas perubahan status maupun riwayat disposisi pimpinan.
    *   Berkas digital tersimpan lokal tanpa mekanisme cadangan terpusat sehingga rawan hilang.
2.  **Celah Arsitektur & Kepatuhan pada Prototipe Sebelumnya:**
    *   Prototipe *frontend-only* terdahulu tidak memiliki backend dan basis data PostgreSQL 3-lapis sebagaimana ditetapkan dalam Laporan Akhir MPSI, sehingga validasi anti-duplikasi tidak atomik, sesi login/logout tidak nyata, dan unggahan berkas PDF tidak tersimpan di server.
    *   Tombol pengalih peran bebas di header membuka celah *bypass* RBAC, sementara fitur pelacak publik sebelumnya memuat *dropdown* daftar ASN dan format penyamaran NIP 16 karakter yang masih menampilkan 8 digit tanggal lahir (`YYYYMMDD`), sehingga berisiko melanggar prinsip pelindungan data pribadi (UU No. 27 Tahun 2022).
    *   Master kategori sebelumnya masih mencampurkan domain kearsipan umum (`MoU` dan `Hibah & Bantuan` dari proyek KP `SIMARDI`) ke dalam sistem beasiswa luar negeri.

## Goals

*   **MOV-1 (Efisiensi Pemisahan Berkas >= 80%):** Menyediakan pengelompokan berkas otomatis berdasarkan daftar baku instansi pengusul (Kementerian/Lembaga/Pemda) disertai ekspor CSV (per instansi dan rekap seluruh instansi) dengan encoding UTF-8 BOM, sanitasi *CSV formula injection*, dan format aman NIP 18 digit, sehingga waktu pemilahan berkas turun dari 5 hari kerja menjadi <= 1 hari kerja.
*   **MOV-2 (Temu Kembali Berkas < 1 Menit):** Menyediakan pencarian kata kunci dan penyaringan lintas parameter (instansi pengusul, negara mitra, kategori beasiswa, status verifikasi, status disposisi, dan tahun anggaran) yang terindeks di PostgreSQL dengan pengukuran waktu kueri server nyata (`X-Query-Time-Ms`) jauh di bawah 60 detik.
*   **MOV-3 (*Zero Duplicate Data Policy* 0%):** Menerapkan pencegahan duplikasi atomik di tingkat basis data menggunakan `UNIQUE(normalized_nomor_surat, nip)` (mengizinkan 1 surat pengantar kolektif untuk banyak ASN) dan *partial unique index* `UNIQUE(nip, kategori_id, tahun_anggaran) WHERE status NOT IN ('DITOLAK', 'DIBATALKAN')`, disertai peringatan lunak untuk kesamaan `Nama Peserta + Instansi + Tahun Anggaran` serta pencatatan jumlah duplikasi yang dicegah pada `Log_Aktivitas` dan `Dashboard`.
*   **Kepatuhan Tata Kelola Pemerintahan & Privasi (SPBE & UU PDP No. 27/2022):**
    *   Autentikasi sesi `HttpOnly` dan RBAC ketat 3 peran internal dengan pemisahan wewenang (*Separation of Duties*) tanpa tombol *role-switcher*.
    *   Penyamaran 14 digit pertama NIP (`**************1003`) di backend pada pelacak publik dan payload terkait, serta pelacakan publik baca-saja wajib gabungan `Nomor Surat Pengantar + 4 Digit Terakhir NIP` dengan pesan galat seragam dan *rate limiting*.
    *   Kejujuran teknis Tahap 04 sebagai **Simulasi Pengesahan Elektronik Lokal (Adapter Pra-Integrasi BSrE-BSSN)** khusus peran `Pimpinan` (dengan konfirmasi ulang kata sandi) yang menyimpan *SHA-256 Integrity Digest* ke `Log_Aktivitas` yang dilindungi sifat *append-only*.
*   **Kemandirian Demo Offline & Kesesuaian Pengujian (Opsi C):** Menjalankan arsitektur Dual-Adapter (`pg` untuk PostgreSQL 18.6 lokal + *fallback* otomatis `PGlite`) dengan 100% aset/font lokal tanpa CDN eksternal, skrip `db:migrate` / `db:seed` / `db:reset`, serta lulus seluruh 47 skenario uji *Black Box Testing* menggunakan data simulasi/anonim.

## Non-Goals

*   Integrasi langsung ke infrastruktur server/intranet Kemensetneg RI, Single Sign-On (SSO) ASN, atau API HSM/PKI produksi BSrE-BSSN.
*   Portal unggah berkas mandiri atau akun login bagi instansi pengusul maupun pendaftar eksternal (tetap baca-saja sesuai keputusan author dan Saran Bab V Laporan Akhir MPSI).
*   Penilaian seleksi substansi akademik atau penetapan kelulusan akhir oleh negara/lembaga donor luar negeri.
*   Pengiriman notifikasi otomatis lintas perangkat (WhatsApp/Email gateway).
*   Penggunaan data pribadi asli ASN (NIK, NIP asli, atau paspor asli) pada data demo maupun pengujian.
*   Pengelolaan arsip non-beasiswa (naskah MoU, *Implementing Arrangement*, atau hibah umum dari lingkup proyek KP `SIMARDI`).

## Open Questions

Seluruh pertanyaan terbuka dan keberatan dari 7 peninjau *Goldfish* telah diselesaikan pada fase brainstorming ([concepts_brief.md](file:///C:/Users/HYPE%20R%20Series/.gemini/antigravity/brain/74eda279-02cb-45b2-be2f-93790233644a/concepts_brief.md)). Catatan redaksional naskah Laporan Akhir MPSI (seperti koreksi *"UU Nomor 43 Tahun 2009 tentang Administrasi beasiswa"* menjadi *"tentang Kearsipan"* serta pembersihan istilah KP/magang di dokumen PDF) dicatat sebagai tindak lanjut dokumen akademik di luar kode aplikasi.

## Critical User Journeys (CUJs)

### CUJ 1: Pencatatan Nominasi & Penegakan *Zero Duplicate Data Policy* (Tim Verifikator — MOV-3)

*   **Given**: Pengguna masuk sebagai `Tim Verifikator / Staf Beasiswa` dan menerima berkas pengusulan resmi dari instansi K/L/Pemda dalam bentuk 1 bundel file PDF (ukuran <= 10 MB) beserta daftar kategori beasiswa dan negara mitra aktif.
*   **When**: Verifikator membuka `Manajemen Nominasi`, memilih `Tambah Nominasi`, mengisi metadata wajib (`Nomor Surat Pengantar`, `Tanggal Surat`, `Tahun Anggaran`, `Instansi Pengusul` dari daftar baku K/L/Pemda atau input kustom ternormalisasi, `NIP 18 digit`, `Nama Peserta`, `Kategori Beasiswa`, `Negara Mitra`), dan melampirkan bundel PDF lalu menekan `Simpan`.
*   **Then**: Server memvalidasi format NIP 18 digit, header *magic bytes* `%PDF-`, serta ukuran file <= 10 MB, menormalisasi `Nomor Surat`, lalu menyimpan baris nominasi dan file PDF ke direktori disk lokal di luar *webroot* dengan nama UUID + `sha256_hash`. Jika kombinasi `(normalized_nomor_surat, nip)` atau `(nip, kategori_id, tahun_anggaran)` aktif sudah terdaftar, database menolak secara atomik (HTTP `409`), menampilkan pesan penolakan spesifik, dan mencatat kejadian blokir duplikasi ke `Log_Aktivitas` serta menaikkan penghitung KPI `Duplikasi Dicegah`. Jika kombinasi `Nama Peserta + Instansi + Tahun` identik pada NIP berbeda, sistem menampilkan peringatan lunak untuk dikonfirmasi.

### CUJ 2: Verifikasi *Checklist* 5 Syarat Beasiswa & Siklus Revisi *In-Place* (Tim Verifikator)

*   **Given**: Terdapat berkas nominasi berstatus `TERDAFTAR` atau `PERLU_REVISI` pada daftar `Manajemen Nominasi`.
*   **When**: Verifikator membuka modal telaah berkas, meninjau bundel PDF melalui endpoint terautentikasi di `<iframe>` native browser, lalu memeriksa 5 butir *checklist* syarat administrasi (`Surat Pengantar K/L`, `SK/NIP ASN`, `LoA/Undangan Donor`, `Sertifikat Bahasa`, `Surat Izin/Tugas Belajar`). Jika ada kekurangan, Verifikator memilih status `PERLU_REVISI` dengan mengisi catatan revisi tersanitasi; setelah instansi pengusul mengirimkan berkas perbaikan secara kedinasan, Verifikator mengunggah PDF pengganti dan memperbarui *checklist* pada entri yang sama; jika 5 syarat terpenuhi, Verifikator menetapkan status `TERVERIFIKASI`.
*   **Then**: Pembaruan berkas saat `PERLU_REVISI` memperbarui entri yang sama secara *in-place* tanpa memicu blokir duplikasi, status pada Pelacak Publik mencerminkan posisi Tahap 02 (`Perlu Revisi` beserta catatan tersanitasi atau `Terverifikasi Lengkap`), dan setiap transisi status serta penggantian file PDF tercatat ke `Log_Aktivitas` yang bersifat *append-only*.

### CUJ 3: Disposisi Pimpinan & Simulasi Pengesahan Elektronik Tahap 04 (Pimpinan Biro KTLN)

*   **Given**: Pengguna masuk sebagai `Pimpinan Biro KTLN` dan terdapat berkas nominasi yang telah berstatus `TERVERIFIKASI` (atau sedang dalam `DISPOSISI_BARU` / `DISPOSISI_DIPROSES`).
*   **When**: Pimpinan membuka modal telaah berkas pada tab `Disposisi Pimpinan`, menunjuk analis/verifikator penanggung jawab (PIC), menuliskan instruksi resmi, serta memperbarui status disposisi (`Baru` -> `Diproses` -> `Selesai`). Setelah disposisi `Selesai`, Pimpinan menekan aksi `Terbitkan Pengesahan Elektronik (Simulasi BSrE-BSSN)` dan memasukkan ulang kata sandi akun Pimpinan untuk konfirmasi (atau memilih `Tolak Nominasi` dengan alasan resmi bila tidak memenuhi syarat).
*   **Then**: Server memverifikasi peran `Pimpinan` dan kata sandi konfirmasi, mengubah status nominasi menjadi `DISAHKAN` (Tahap 04), membentuk nomor tanda pengesahan simulasi serta **SHA-256 Integrity Digest** (gabungan payload nominasi, hash PDF, ID Pimpinan, dan *timestamp*), menyimpannya ke `Log_Aktivitas`, dan menampilkan penanda eksplisit *Simulasi Pengesahan Elektronik Lokal (Pra-Integrasi BSrE-BSSN)* beserta kode verifikasi integritas pada lembar kendali dan Pelacak Publik.

### CUJ 4: Pencarian Cepat, Pemisahan Berkas per Instansi, & Ekspor CSV Aman (Pengguna Internal — MOV-1 & MOV-2)

*   **Given**: Pengguna terautentikasi (`Administrator`, `Tim Verifikator`, atau `Pimpinan`) membuka menu `Dashboard` atau `Manajemen Nominasi` yang memuat arsip nominasi lintas instansi pengusul.
*   **When**: Pengguna mengetik kata kunci (`Nomor Surat`, `Nama Peserta`, `NIP`, atau `Perihal`) dan menerapkan filter (`Instansi Pengusul`, `Negara Mitra`, `Kategori`, `Status Verifikasi`, `Status Disposisi`, `Tahun Anggaran`), atau beralih ke mode `Pemisahan Berkas per Instansi` lalu menekan tombol `Ekspor CSV` (per satu instansi maupun seluruh instansi).
*   **Then**: Server mengembalikan hasil pencarian terindeks beserta header/metrik waktu kueri nyata (`X-Query-Time-Ms` < 1 menit), mengelompokkan ringkasan berkas per instansi secara otomatis, serta menghasilkan file CSV ber-UTF-8 BOM (`\uFEFF`) dengan sanitasi karakter awalan `=`, `+`, `-`, `@` dan format NIP 18 digit aman Excel; setiap aktivitas ekspor dicatat ke `Log_Aktivitas`.

### CUJ 5: Pelacakan Progres 4 Tahap Baca-Saja Tanpa Kebocoran PII (Instansi Pengusul / Publik — UU PDP)

*   **Given**: Pengunjung eksternal (operator instansi pengusul atau calon peserta) mengakses *Public Shell* pada menu `Beranda` atau kolom pelacakan di halaman `Masuk` tanpa login.
*   **When**: Pengunjung memasukkan kombinasi wajib **`Nomor Surat Pengantar`** dan **`4 Digit Terakhir NIP`** secara tepat pada formulir `Lacak Progres` lalu menekan tombol `Lacak Status` (jika gagal/tidak cocok, sistem mengembalikan pesan seragam `"Data tidak ditemukan"` dan menerapkan pembatasan laju permintaan).
*   **Then**: Backend memproyeksikan status internal ke 4 tahap progres baca-saja (`01 Registrasi Surat`, `02 Verifikasi KTLN`, `03 Disposisi Pimpinan`, `04 Pengesahan Akhir`), menyamarkan 14 digit pertama NIP (`**************1003`), hanya menampilkan metadata publik aman + catatan revisi tersanitasi atau penanda simulasi pengesahan Tahap 04, tanpa pernah menampilkan daftar dropdown peserta lain atau mengizinkan pengunduhan dokumen internal.

### CUJ 6: Pengelolaan Master Data & Akun Internal (Administrator — *Separation of Duties*)

*   **Given**: Pengguna masuk sebagai `Administrator` yang berwenang atas master sistem dan akun pengguna, namun tidak memiliki hak eksekusi verifikasi dokumen maupun disposisi pimpinan (*Separation of Duties*).
*   **When**: Administrator membuka menu `Kategori` untuk mengelola 6 program murni beasiswa/pelatihan luar negeri (`kode_kategori`, `nama_program`, `jenis_dokumen`, `kuota_tahunan`, toggle aktif/nonaktif), menu `Negara Mitra` untuk mengelola negara/lembaga donor (`Bilateral`/`Multilateral`, kawasan, fokus sektor, status aktif), atau panel `Manajemen Pengguna` untuk menambah/mengubah akun 3 peran internal maupun menonaktifkan akun staf yang tidak lagi bertugas.
*   **Then**: Server menegakkan proteksi integritas (Administrator tidak dapat menghapus atau menurunkan perannya sendiri maupun menonaktifkan `Administrator` aktif terakhir; master kategori/negara mitra yang sudah direferensikan nominasi tidak dihapus paksa melainkan dinonaktifkan via `is_active`), dan seluruh perubahan master data maupun akun tercatat pada `Log_Aktivitas`.


--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Arsitektur Tiga Lapis (*Three-Tier Local Architecture*) & Pemisahan *Shell*

```text
+----------------------------------------------------------------------------------+
| PRESENTATION LAYER (React 18 + TypeScript + Vite + Tailwind CSS + Shadcn UI)     |
| 100% Aset & Font Lokal (@fontsource/public-sans, plus-jakarta-sans, lucide-react)|
|                                                                                  |
|  [PublicLayout]                            [InternalLayout — Auth Guarded]       |
|  - / (Beranda + Lacak Progres 4 Tahap)     - /app/beranda (Ringkasan Tugas)      |
|  - /tentang (Profil & Tata Kelola)         - /app/dashboard (KPI MOV & Grafik)   |
|  - /masuk (Gerbang Login 3 Peran)          - /app/nominasi (Tabel, Instansi, CSV)|
|                                            - /app/kategori (6 Skema Beasiswa)    |
|                                            - /app/negara-mitra (Donor & Mitra)   |
|                                            - /app/tentang                        |
|                                            - /app/pengguna (Panel Admin RBAC)    |
|                                            - Aksi Keluar (Header Kontekstual)    |
+-----------------------------------------+----------------------------------------+
                                          | REST JSON + Cookie HttpOnly (/api/*)
                                          v
+----------------------------------------------------------------------------------+
| APPLICATION LAYER (Node.js v24 + Express + TypeScript)                           |
| - Middleware: requireAuth, requireRole, rateLimiter, correlationId, queryTimer   |
| - Validasi: zod schema | Upload: multer streaming (<= 10 MB + magic bytes %PDF-) |
| - Layanan: EndorsementService (Adapter SHA-256 Pra-Integrasi BSrE-BSSN), CSV     |
+-----------------------------------------+----------------------------------------+
                                          | Antarmuka Tunggal DbAdapter (SQL Murni)
                    +---------------------+---------------------+
                    v (DATABASE_URL aktif)                      v (Fallback otomatis)
+-----------------------------------+     +----------------------------------------+
| PostgreSQL 18.6 Lokal (driver pg) |     | Embedded PostgreSQL (PGlite ./data/)   |
| + File PDF Lokal (./data/uploads/)|     | + File PDF Lokal (./data/uploads/)     |
+-----------------------------------+     +----------------------------------------+
```

Struktur navigasi menjaga tepat 8 menu utama pada Laporan Akhir MPSI (`Beranda`, `Masuk`, `Dashboard`, `Manajemen Nominasi`, `Kategori`, `Negara Mitra`, `Tentang`, `Keluar`). `Masuk` tampil pada `PublicLayout` saat belum login, sedangkan setelah terautentikasi pengguna diarahkan ke `InternalLayout` di mana `Masuk` digantikan aksi `Keluar` di header; panel pengelolaan akun internal (`/app/pengguna`) ditempatkan di dalam ruang kerja `Administrator`.

### 2. Skema Basis Data Relasional (6 Entitas Inti MPSI + Tabel Sesi Infrastruktur)

Seluruh DDL ditulis dalam SQL PostgreSQL murni tanpa ekstensi C eksternal agar identik di PostgreSQL 18.6 maupun `PGlite`:

```sql
-- 1. roles
CREATE TABLE roles (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) NOT NULL UNIQUE CHECK (code IN ('ADMIN', 'VERIFIKATOR', 'PIMPINAN')),
  name VARCHAR(80) NOT NULL,
  description TEXT NOT NULL
);

-- 2. users
CREATE TABLE users (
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
CREATE TABLE kategori (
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
CREATE TABLE negara_mitra (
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
CREATE TABLE nominasi (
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
CREATE UNIQUE INDEX uq_nominasi_surat_nip_aktif
  ON nominasi (nomor_surat_norm, nip_peserta)
  WHERE deleted_at IS NULL AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN');

CREATE UNIQUE INDEX uq_nominasi_nip_kategori_tahun_aktif
  ON nominasi (nip_peserta, kategori_id, tahun_anggaran)
  WHERE deleted_at IS NULL AND status_alur NOT IN ('DITOLAK', 'DIBATALKAN');

-- Indeks Pencarian MOV-2 (< 1 Menit) & Pengelompokan MOV-1
CREATE INDEX idx_nominasi_instansi ON nominasi (instansi_pengusul) WHERE deleted_at IS NULL;
CREATE INDEX idx_nominasi_status ON nominasi (status_alur, disposisi_status) WHERE deleted_at IS NULL;
CREATE INDEX idx_nominasi_surat_lower ON nominasi (LOWER(nomor_surat)) WHERE deleted_at IS NULL;
CREATE INDEX idx_nominasi_peserta_lower ON nominasi (LOWER(nama_peserta)) WHERE deleted_at IS NULL;
CREATE INDEX idx_nominasi_nip ON nominasi (nip_peserta) WHERE deleted_at IS NULL;

-- 6. log_aktivitas (Append-Only Audit Trail)
CREATE TABLE log_aktivitas (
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

CREATE TRIGGER trg_log_aktivitas_immutable
  BEFORE UPDATE OR DELETE ON log_aktivitas
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Tabel Infrastruktur: user_sessions (pembatalan sesi nyata saat Keluar)
CREATE TABLE user_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  expires_at TIMESTAMPTZ NOT NULL,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 3. *Finite State Machine* (Status Internal -> Proyeksi 4 Tahap Publik)

| `status_alur` Internal | Transisi Berikutnya yang Sah | Peran Berwenang | Prasyarat Wajib | Proyeksi Pelacak Publik (4 Tahap) |
| :--- | :--- | :--- | :--- | :--- |
| `TERDAFTAR` | `PERLU_REVISI`, `TERVERIFIKASI`, `DIBATALKAN` | Verifikator (`PERLU_REVISI`/`TERVERIFIKASI`), Admin (`DIBATALKAN` via `DELETE`) | Bundel PDF valid terlampir | Tahap 01 Selesai, Tahap 02 Menunggu |
| `PERLU_REVISI` | `PERLU_REVISI` (*re-upload* PDF *in-place* via `PUT`), `TERVERIFIKASI`, `DIBATALKAN` | Verifikator (`PUT`/`PERLU_REVISI`/`TERVERIFIKASI`), Admin (`DIBATALKAN` via `DELETE`) | Catatan revisi publik wajib terisi; *re-upload* PDF di `PUT` mereset `checklist_syarat` ke `false` | Tahap 01 Selesai, Tahap 02 `Perlu Revisi` + catatan tersanitasi |
| `TERVERIFIKASI` | `DISPOSISI_BARU`, `PERLU_REVISI`, `DITOLAK` | Verifikator (`PERLU_REVISI`), Pimpinan (`DISPOSISI_BARU` / `DITOLAK`) | **5/5** butir `checklist_syarat` bernilai `true` | Tahap 02 Selesai, Tahap 03 Menunggu Telaah |
| `DISPOSISI_BARU` | `DISPOSISI_DIPROSES`, `DITOLAK` | Pimpinan (`DISPOSISI_BARU` -> `DIPROSES` / `DITOLAK`), PIC ditunjuk (`DIPROSES`) | `pic_user_id` & `instruksi_disposisi` wajib diisi Pimpinan | Tahap 02 Selesai, Tahap 03 `Diproses (Baru)` |
| `DISPOSISI_DIPROSES` | `DISAHKAN`, `PERLU_REVISI`, `DITOLAK` | Pimpinan (`DISAHKAN` / `DITOLAK` / `RETURN_TO_REVISION` via `/dispose`), PIC (`SELESAI` pra-sah) | `RETURN_TO_REVISION` mereset disposisi ke `BELUM`; `DISAHKAN` mewajibkan `disposisi_status = 'SELESAI'` | Tahap 02 Selesai, Tahap 03 `Diproses` |
| `DISAHKAN` | *(Terminal, imutabel — `DELETE` ditolak `409 IMMUTABLE_RECORD`)* | Pimpinan (hanya transisi masuk) | Konfirmasi ulang sandi Pimpinan + SHA-256 digest | Tahap 04 Selesai (`Simulasi Pengesahan BSrE-BSSN`) |
| `DITOLAK` | *(Terminal, melepaskan indeks unik aktif MOV-3)* | Khusus `Pimpinan` (dari `TERVERIFIKASI`, `DISPOSISI_BARU`, `DISPOSISI_DIPROSES`) | `alasan_terminal` & `terminal_from_status` wajib tercatat | Penanda status terminal pada tahap terjadinya penolakan |
| `DIBATALKAN` | *(Terminal, melepaskan indeks unik aktif MOV-3)* | Khusus `Administrator` melalui `DELETE /api/nominasi/:id` | Mengisi `status_alur = 'DIBATALKAN'` dan `deleted_at = NOW()` | Tidak tampil di pelacak publik (`404 Data tidak ditemukan`) |

### 4. Matriks Otorisasi RBAC (*Separation of Duties*)

| Fitur / Modul | Publik (Tanpa Login) | Administrator | Tim Verifikator / Staf | Pimpinan Biro KTLN |
| :--- | :---: | :---: | :---: | :---: |
| `Beranda` & `Tentang` Publik + Lacak 4 Tahap (`Nomor Surat + 4 Digit NIP`) | Baca | Baca | Baca | Baca |
| `Dashboard` Analitik & KPI MOV | Ditolak (`401`) | Baca | Baca | Baca |
| `Manajemen Nominasi` — Daftar, Cari, Pratinjau PDF, Pemisahan Instansi, Ekspor CSV | Ditolak (`401`) | Baca + Ekspor | Baca + Tambah + Ubah + Ekspor | Baca + Ekspor |
| Hapus Lunak (`DIBATALKAN` / `deleted_at`) Berkas Nominasi | Ditolak | Izinkan | Ditolak (`403`) | Ditolak (`403`) |
| Tab `Verifikasi Kelengkapan` (5 Checklist & `PERLU_REVISI` / `TERVERIFIKASI`) | Ditolak | Ditolak (`403`) | Izinkan | Ditolak (`403`) |
| Tab `Disposisi Pimpinan` & Eksekusi Tahap 04 (Konfirmasi Sandi + SHA-256) | Ditolak | Ditolak (`403`) | Update progres PIC saja | Izinkan Penuh |
| `Kategori` & `Negara Mitra` (Tambah/Ubah/Toggle Aktif) | Ditolak | Izinkan | Baca-Saja | Baca-Saja |
| `Manajemen Pengguna` & `Log_Aktivitas` (Baca Audit Trail) | Ditolak | Kelola Akun + Baca Audit | Ditolak (`403`) | Baca Audit |

*Aturan pengaman Administrator:* Sistem menolak penghapusan atau penurunan peran atas akun sendiri serta menolak penonaktifan satu-satunya `Administrator` aktif.

### 5. Kontrak API REST, *Error Envelope*, & Pipeline Khusus

*   **Endpoint Utama:**
    *   `GET /api/health` — Cek status driver aktif (`pg` vs `pglite`), versi migrasi, dan izin tulis `./data/uploads`.
    *   `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` — Autentikasi cookie `HttpOnly; SameSite=Lax`, hashing sandi `crypto.scrypt` + `timingSafeEqual`, pembatalan baris `user_sessions` saat logout.
    *   `POST /api/public/track` — Pelacak publik 4 tahap dengan body `{ nomor_surat, nip_last4 }`, *rate limit* 15 req/menit per IP, penyamaran 14 digit NIP, dan pesan galat seragam (`"Data tidak ditemukan"`).
    *   `GET /api/dashboard` — KPI MOV-1/2/3 (termasuk hitungan `DUPLICATE_BLOCKED` dari `log_aktivitas`), grafik 6 kategori, 3 status disposisi, top 5 negara mitra, dan ringkasan log terbaru.
    *   `GET /api/nominasi`, `POST /api/nominasi` (multipart PDF), `GET /api/nominasi/:id`, `PUT /api/nominasi/:id` (edit/revisi *in-place* dengan cek `row_version`), `DELETE /api/nominasi/:id` (khusus Admin), `GET /api/nominasi/:id/pdf` (stream PDF ber-RBAC + `X-Content-Type-Options: nosniff`), `PATCH /api/nominasi/:id/verify`, `PATCH /api/nominasi/:id/dispose`, `POST /api/nominasi/:id/endorse`, `GET /api/nominasi/export-csv`.
    *   `GET/POST/PUT /api/kategori`, `GET/POST/PUT /api/negara-mitra`, `GET/POST/PUT/PATCH /api/users`, `GET /api/audit-logs`.
*   **Standar *Error Envelope*:** Seluruh error backend mengembalikan format seragam `{ "error": { "code": "...", "message": "...", "details": ..., "correlationId": "..." } }` dengan kode HTTP presisi: `400` (payload rusak), `401` (belum login/sesi kedaluwarsa), `403` (pelanggaran RBAC), `404` (tidak ditemukan), `409` (duplikasi MOV-3 dari error PG `23505` atau konflik `row_version`), `413` (PDF > 10 MB), `422` (validasi field atau *magic bytes* non-PDF), `429` (*rate limit* pelacak publik).
*   **Pipeline Unggah PDF Aman:** `multer` membatasi ukuran tepat `10 * 1024 * 1024` byte sebelum simpan, server memverifikasi 5 byte awal `%PDF-`, menghitung `sha256`, menyimpan dengan nama `<uuid>.pdf` di luar *webroot* (`./data/uploads/`), menghapus file sementara jika transaksi DB gagal/*rollback*, dan hanya menghapus file PDF lama setelah commit penggantian revisi berhasil.
*   **Pipeline Ekspor CSV (MOV-1):** Server menghasilkan CSV per instansi atau semua instansi dengan awalan UTF-8 BOM (`\uFEFF`), melakukan sanitasi *CSV Formula Injection* (menambahkan awalan petik tunggal `' ` jika nilai dimulai karakter `=`, `+`, `-`, `@`, `\t`, `\r`), memformat kolom NIP 18 digit agar tidak berubah menjadi notasi ilmiah di Excel, dan mencatat event `CSV_EXPORTED` ke `log_aktivitas`.
*   **`EndorsementService` Adapter:** Antarmuka terisolasi (`issueEndorsement(nomination, pimpinanUser)`) yang di fase lokal ini melakukan *hashing* SHA-256 atas metadata + `pdf_sha256` + ID Pimpinan + waktu UTC dan menghasilkan nomor `BSRE-SIM-YYYY-XXXXXX` dengan flag `OFFLINE_SIMULATION`, sehingga kelak dapat diganti adapter API BSrE-BSSN tanpa merombak alur kerja utama.
*   **Skrip Bootstrap Lokal (Opsi C):** Tersedia skrip `npm run db:migrate`, `npm run db:seed` (mengisi 3 akun uji per peran, 6 kategori beasiswa, negara mitra bilateral/multilateral, daftar baku instansi K/L/Pemda, data nominasi anonim lintas 4 tahap beserta file PDF valid di `./data/uploads/`), dan `npm run db:reset` untuk pembersihan instan sebelum demo atau uji ulang.

### 6. Klarifikasi Kesiapan Implementasi (*Builder Check Resolutions*)

*   **Aturan Multi-Baris & Hapus Lunak Pelacak Publik (`POST /api/public/track`):** Mengecualikan baris dengan `deleted_at IS NOT NULL` (mengembalikan `404 Data tidak ditemukan` secara seragam). Jika terdapat lebih dari satu kecocokan (misal pengajuan ulang pasca `DITOLAK`), kueri mengurutkan baris aktif sebelum `DITOLAK` lalu `updated_at DESC LIMIT 1` untuk mengembalikan 1 objek DTO aman (`nomor_surat`, `instansi_pengusul`, `nama_peserta`, `nip_peserta_masked`, `kategori_program`, `negara_mitra`, `tahun_anggaran`, proyeksi 4 tahap, `catatan_revisi_publik` saat `PERLU_REVISI`, `alasan_terminal` saat `DITOLAK`, serta `pengesahan_nomor` + awalan digest + `OFFLINE_SIMULATION` pada Tahap 04).
*   **Direktori PIC & Otoritas Progres `/dispose`:** Ditambahkan endpoint terlingkup `GET /api/users/pic-options` (khusus `PIMPINAN` dan `ADMIN`, hanya mengembalikan `{ id, full_name, jabatan }` dari akun `VERIFIKATOR` aktif). Pada `PATCH /api/nominasi/:id/dispose`, `PIMPINAN` dapat menetapkan PIC serta menggerakkan disposisi (`BARU -> DIPROSES -> SELESAI`), menolak (`DITOLAK`), atau mengembalikan ke revisi (`RETURN_TO_REVISION` -> mereset `disposisi_status = 'BELUM'`, `pic_user_id = NULL`, `instruksi_disposisi = NULL`, `disposed_at = NULL`, sambil menjaga `checklist_syarat`), sedangkan `VERIFIKATOR` hanya dapat memperbarui progres disposisi apabila `req.user.id === nominasi.pic_user_id` (`403` jika bukan PIC).
*   **Batas Penyamaran NIP UU PDP (`maskNipPublic` & `maskNipOfficer`):** Keduanya memakai masker 14 digit pertama (`**************XXXX`). Daftar tabel internal, detail umum, dan ekspor CSV menampilkan `nip_peserta_masked` secara bawaan; NIP 18 digit penuh hanya dikembalikan pada `GET /api/nominasi/:id` untuk peran `VERIFIKATOR` (kebutuhan sunting) dan `nip_petugas` penuh hanya pada `GET /api/users` untuk `ADMIN`.
*   **Jabat Tangan Peringatan Duplikat Lunak (*Soft-Duplicate*):** Ditambahkan endpoint pre-check JSON `POST /api/nominasi/check-duplicate` (dipanggil sebelum mengunggah PDF hingga 10 MB) serta flag `confirm_soft_duplicate=true` pada `POST/PUT /api/nominasi`. Jika request multipart dikirim tanpa konfirmasi, server mengembalikan `409 SOFT_DUPLICATE_WARNING` (tanpa menaikkan KPI `DUPLICATE_BLOCKED`), membersihkan berkas sementara yang terunggah, dan mencatat `SOFT_DUPLICATE_OVERRIDDEN` apabila dikonfirmasi.
*   **Batas Sunting `PUT /api/nominasi/:id` & Penggantian PDF Revisi:** Hanya diizinkan bagi `VERIFIKATOR` saat `status_alur IN ('TERDAFTAR', 'PERLU_REVISI')` (`409` di status lain). Penggantian berkas PDF atau identitas inti saat `PERLU_REVISI` menaikkan `pdf_version` dan mereset seluruh 5 butir `checklist_syarat` menjadi `false`. Penggantian PDF *in-place* ditempatkan di `NominasiFormModal` (dapat dibuka langsung lewat tautan dari Tab 2 `VerifikasiDisposisiModal`), sehingga `PATCH /verify` tetap murni JSON.
*   **Sifat `kategori.kuota_tahunan`:** Bersifat informasi/pelaporan pada `KategoriPage` dan `DashboardPage` tanpa pembatasan kuota keras di server (selaras dengan Non-Goals dan Laporan Akhir MPSI Out-of-Scope butir 6).

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Prototipe Frontend-Only Tanpa Backend & Basis Data Nyata
*   **Pros**: Tidak memerlukan konfigurasi server backend maupun skema basis data; perubahan UI cepat diujicobakan di browser.
*   **Cons**: Tidak memenuhi arsitektur tiga lapis PostgreSQL pada Laporan Akhir MPSI; pencegahan duplikasi (MOV-3) tidak atomik terhadap kondisi balap; tidak memiliki sesi autentikasi server nyata untuk `Masuk`/`Keluar`; dan tidak menyimpan unggahan PDF secara persisten.
*   **Reason for Rejection**: Rejected by author: Laporan Akhir MPSI mensyaratkan arsitektur tiga lapis berbasis PostgreSQL serta penegakan RBAC dan validasi data yang dapat diuji secara nyata di server.

### Alternative B: PostgreSQL 18.6 Lokal Tunggal Tanpa Fallback (Opsi A)
*   **Pros**: Memakai satu jalur driver `pg` langsung tanpa lapisan adaptor tambahan dan isi tabel dapat diperiksa langsung lewat `pgAdmin` atau `psql` saat sidang.
*   **Cons**: Sangat bergantung pada status service Windows PostgreSQL 18.6 dan kecocokan kredensial `.env`; berisiko gagal saat demo dijalankan di laptop anggota kelompok lain yang belum memasang atau mengonfigurasi PostgreSQL.
*   **Reason for Rejection**: Rejected by author: Risiko kegagalan teknis akibat perbedaan lingkungan laptop saat sidang terlalu tinggi dibanding manfaat menghilangkan ~40 baris adaptor.

### Alternative C: Embedded PostgreSQL (`PGlite`) Tunggal Tanpa Mode PostgreSQL 18.6 (Opsi B)
*   **Pros**: Berjalan langsung tanpa instalasi service OS maupun pengaturan kata sandi DB di perangkat mana pun.
*   **Cons**: Berkas data terkunci oleh proses Node.js saat aplikasi aktif sehingga penguji tidak dapat membuka dan memverifikasi tabel secara bersamaan melalui `pgAdmin` atau `psql`.
*   **Reason for Rejection**: Rejected by author: Mengurangi transparansi inspeksi basis data langsung oleh dosen penguji dibanding pendekatan Dual-Adapter (Opsi C) yang tetap menyediakan fallback `PGlite`.

### Alternative D: Mengganti PostgreSQL dengan `node:sqlite`
*   **Pros**: Bawaan Node.js v24 tanpa ketergantungan paket eksternal maupun service database.
*   **Cons**: Tidak sesuai dengan spesifikasi PostgreSQL yang terkunci di Laporan Akhir MPSI Bab I–V (termasuk tipe `JSONB`, trigger PL/pgSQL *append-only*, dan *partial unique index* berbasis PostgreSQL).
*   **Reason for Rejection**: Rejected by author: Menyimpang dari dokumen rancangan MPSI yang sudah disepakati dan mengurangi kesesuaian saat verifikasi skema terhadap laporan tertulis.

### Alternative E: Pengalih Peran Instan di Header & Dropdown Daftar Peserta di Pelacak Publik
*   **Pros**: Memudahkan perpindahan peran cepat dalam satu tab browser saat presentasi dan memudahkan pemilihan contoh berkas pada pelacak publik.
*   **Cons**: Melanggar kontrol otorisasi RBAC standar pemerintahan, membocorkan daftar seluruh ASN peserta beasiswa ke publik (bertentangan dengan UU PDP No. 27 Tahun 2022), serta bertentangan dengan skenario pengujian autentikasi 3 peran.
*   **Reason for Rejection**: Rejected by author: Keamanan RBAC dan perlindungan data pribadi ASN diprioritaskan; kecepatan demo antar-peran ditangani melalui profil/jendela browser terpisah.

### Alternative F: Mempertahankan Kategori Non-Beasiswa (MoU & Hibah dari Proyek KP `SIMARDI`)
*   **Pros**: Tidak perlu membersihkan data contoh lama dari prototipe `SIMARDI`.
*   **Cons**: Mencampurkan domain kearsipan umum proyek KP ke dalam sistem beasiswa luar negeri sehingga berisiko dianggap masih menduplikasi topik laporan KP.
*   **Reason for Rejection**: Rejected by author: Proyek ini resmi di-*rebrand* menjadi `SINOBEL` dengan domain murni 6 skema Beasiswa & Pelatihan Teknis Luar Negeri ASN.

### Alternative G: Penyimpanan PDF sebagai `BYTEA` di Database & *Custom PDF.js Canvas Viewer*
*   **Pros**: Seluruh metadata dan biner PDF berada dalam satu file cadangan basis data.
*   **Cons**: Membebani kapasitas serta performa query PostgreSQL/PGlite untuk lampiran hingga 10 MB per nominasi dan menambah bug rendering antarmuka pada *custom viewer* PDF.js.
*   **Reason for Rejection**: Rejected by author: Penyimpanan disk lokal di luar *webroot* dengan pemeriksaan *magic bytes* `%PDF-`, `sha256_hash`, dan pratinjau `<iframe>` bawaan peramban jauh lebih ringan dan stabil.

### Alternative H: Portal Unggah Berkas Mandiri untuk Instansi Pengusul Eksternal
*   **Pros**: Instansi K/L/Pemda dapat mengunggah perbaikan berkas revisi secara langsung tanpa melalui staf Biro KTLN.
*   **Cons**: Menambah peran ke-4 beserta alur registrasi/verifikasi akun instansi eksternal di luar batas Laporan Akhir MPSI (Bab V hal. 73 menempatkannya sebagai pengembangan tahap berikutnya).
*   **Reason for Rejection**: Rejected by author: Pelacakan eksternal dikunci pada mode baca-saja 4 tahap agar cakupan proyek MPSI tetap terkendali dan selaras dengan batasan laporan akhir.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Keamanan & Privasi Data (UU PDP No. 27/2022 & SPBE):**
    *   Autentikasi berbasis sesi server (`HttpOnly; SameSite=Lax`) dengan *idle timeout* 60 menit dan *absolute timeout* 8 jam; penyimpan sandi memakai `crypto.scrypt` bawaan Node.js v24 dan `crypto.timingSafeEqual`.
    *   Penyamaran 14 digit awal NIP (`**************1003`) dieksekusi di backend sebelum serialisasi DTO pada pelacak publik, serta penyamaran NIP petugas pada payload dan redaksi total NIP/kata sandi dari log aplikasi/error handler.
    *   `log_aktivitas` dijamin *append-only* oleh trigger database (`BEFORE UPDATE OR DELETE`) tanpa endpoint ubah/hapus bagi peran mana pun.
*   **Kinerja & Telemetri (MOV-2):**
    *   Waktu pencarian dan penyaringan di `Manajemen Nominasi` ditargetkan < 1 menit (< 60.000 ms) menggunakan indeks PostgreSQL dan paginasi sisi server (`6 / 10 / 25` baris per halaman).
    *   Setiap permintaan pencarian mengembalikan header `X-Query-Time-Ms` yang diukur nyata di backend dan mencatat peringatan di log konsol server apabila kueri melewati ambang 500 ms.
*   **Ketahanan Offline & Kompatibilitas Demo:**
    *   100% aset frontend (font, ikon, komponen CSS/JS) dibundel lokal tanpa panggilan ke CDN internet, sehingga lulus uji operasi penuh dalam mode *Airplane Mode* pada peramban Chrome/Edge/Firefox di Windows 11.
    *   Adaptor Opsi C otomatis memverifikasi koneksi PostgreSQL 18.6 saat *startup* dan beralih ke penyimpanan lokal `PGlite` jika layanan DB eksternal tidak tersedia, disertai verifikasi `GET /api/health`.

--------------------------------------------------------------------------------

### Additional Resources

*   [Laporan_Akhir_MPSI_Kelompok_2_SI24A_SINOBEL.pdf](file:///c:/Users/HYPE%20R%20Series/Documents/BUANA%20PERJUANGAN%20KARAWANG%20UNIVERSITY/SI%20SEMESTER%205/MANAJEMEN%20PROYEK%20SISTEM%20INFORMASI/SINOBEL/Laporan_Akhir_MPSI_Kelompok_2_SI24A_SINOBEL.pdf) — Referensi utama Bab I–V (MOV, FR-01–FR-10, NFR-01–NFR-07, 8 menu utama, WBS, RAB, Risk Register, dan 47 Black Box Test Cases).
*   [Laporan_Dokumentasi_Website_SINOBEL_Kelompok_2_SI24A.docx](file:///c:/Users/HYPE%20R%20Series/Documents/BUANA%20PERJUANGAN%20KARAWANG%20UNIVERSITY/SI%20SEMESTER%205/MANAJEMEN%20PROYEK%20SISTEM%20INFORMASI/SINOBEL/Laporan_Dokumentasi_Website_SINOBEL_Kelompok_2_SI24A.docx) — Referensi visual antarmuka, pelacak progres 4 tahap, penyamaran NIP, dan komponen modal telaah/disposisi.
*   [TUGAS_KELOMPOK_MPSI_SIMARDI_KEL2.docx](file:///c:/Users/HYPE%20R%20Series/Documents/BUANA%20PERJUANGAN%20KARAWANG%20UNIVERSITY/SI%20SEMESTER%205/MANAJEMEN%20PROYEK%20SISTEM%20INFORMASI/SINOBEL/TUGAS_KELOMPOK_MPSI_SIMARDI_KEL2.docx) — Dokumen historis sebelum *rebranding* (`SIMARDI`) yang menjadi acuan pembersihan ruang lingkup non-beasiswa.
*   [concepts_brief.md](file:///C:/Users/HYPE%20R%20Series/.gemini/antigravity/brain/74eda279-02cb-45b2-be2f-93790233644a/concepts_brief.md) — Ringkasan hasil *brainstorming* 7 peninjau *Goldfish* dan ketetapan final author.

### Future Improvements

*   **Integrasi Infrastruktur Pusat Data Kemensetneg & BSrE-BSSN Produksi:** Mengganti adapter `EndorsementService` simulasi lokal dengan integrasi API resmi BSrE-BSSN (HSM/PAdES) serta SSO kepegawaian ASN setelah sertifikasi keamanan SPBE.
*   **Portal Mandiri Instansi Pengusul:** Menyediakan akun terverifikasi bagi operator Kementerian/Lembaga/Pemda untuk mengunggah langsung berkas nominasi awal dan berkas perbaikan status `PERLU_REVISI`.
*   **Notifikasi Otomatis Lintas Kanal:** Pengiriman pemberitahuan status verifikasi/revisi dan disposisi melalui surel dinas atau gateway pesan resmi secara terjadwal.


--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

Seluruh perubahan di bawah ini merinci berkas baru yang akan dibangun pada folder proyek `SINOBEL` setelah dokumen desain selesai ditinjau dan disetujui. Tidak ada kode implementasi yang ditulis pada tahap desain ini.

#### A. Konfigurasi Proyek & Skrip Root

##### 1. `./package.json` (Create)
*   **Type / Scope**: Konfigurasi Paket & Skrip NPM (`npm`)
*   **Proposed Changes**: Menetapkan skrip `dev`, `dev:server`, `dev:client`, `build`, `typecheck`, `test`, `test:blackbox`, `db:migrate`, `db:seed`, dan `db:reset`, serta mendeklarasikan dependensi lokal (`react`, `react-dom`, `react-router-dom`, `tailwindcss`, `lucide-react`, `@fontsource/public-sans`, `@fontsource/plus-jakarta-sans`, `express`, `pg`, `@electric-sql/pglite`, `multer`, `zod`, `cookie-parser`, `vitest`, `supertest`, `tsx`, `concurrently`, `@types/*`). Alasan: menyatukan seluruh siklus build, database offline, dan 47 uji otomatis dalam satu proyek tanpa dependensi CDN.

##### 2. `./tsconfig.json`, `./tsconfig.server.json`, `./vite.config.ts`, `./tailwind.config.ts`, `./postcss.config.js` (Create)
*   **Type / Scope**: Konfigurasi Kompilasi TypeScript & Bundler Vite
*   **Proposed Changes**: Mengaktifkan pemeriksaan tipe ketat (`strict: true`) secara terpisah untuk *client* (`src/`, `shared/`) dan *server* (`server/`, `shared/`), mengatur proxy Vite `/api` -> `http://127.0.0.1:4000` agar cookie sesi `HttpOnly` berjalan pada satu *origin* lokal, serta mengonfigurasi Tailwind CSS lokal.

##### 3. `./.env.example` & `./.gitignore` (Create)
*   **Type / Scope**: Kontrak Lingkungan & Pengabaian Git
*   **Proposed Changes**: Mendefinisikan kontrak variabel `PORT`, `DATABASE_URL`, `DB_DRIVER`, `DB_FALLBACK_PGLITE`, `PGLITE_DATA_DIR`, `UPLOAD_DIR`, dan `SESSION_SECRET` pada `.env.example`, serta mengecualikan `./data/`, `node_modules/`, `dist/`, dan `.env` pada `.gitignore` agar berkas PDF unggahan dan data demo tidak ikut terkomit.

#### B. Modul Domain Bersama (`shared/`)

##### 4. `./shared/constants.ts` (Create)
*   **Type / Scope**: Konstanta Domain Bersama
*   **Proposed Changes**: Memusatkan daftar baku instansi pengusul K/L/Pemda (`STANDARD_AGENCIES`), 6 skema murni `kategori`, 5 kunci wajib `checklist_syarat`, enum `STATUS_ALUR`, `DISPOSISI_STATUS`, dan `ROLE_CODES` agar validasi frontend dan backend selalu identik.

##### 5. `./shared/fsm.ts` (Create)
*   **Type / Scope**: Mesin Status (*Finite State Machine*)
*   **Proposed Changes**: Menyediakan fungsi murni `canTransition(from, to, role)` untuk menegakkan aturan transisi status alur dan `projectPublicStages(record)` untuk memproyeksikan status internal ke 4 tahap baca-saja pada Pelacak Publik secara deterministik.

##### 6. `./shared/privacy.ts` (Create)
*   **Type / Scope**: Utilitas Kepatuhan UU PDP & Normalisasi
*   **Proposed Changes**: Menyediakan `maskNipPublic(nip)` (`**************1003`), `maskNipOfficer(nip)`, `scrubSensitiveText(text)` (redaksi otomatis pola 18 digit NIP di log), dan `normalizeNomorSurat(raw)` (trim, uppercase, perapian spasi sebelum cek indeks unik MOV-3).

##### 7. `./shared/types.ts` (Create)
*   **Type / Scope**: Kontrak Tipe TypeScript DTO
*   **Proposed Changes**: Mendefinisikan tipe antarmuka permintaan/respons API REST, *error envelope*, ringkasan KPI Dashboard, proyeksi Pelacak Publik, entitas master, dan metadata *audit trail*.

#### C. Backend & Lapisan Data Dual-Adapter (`server/`)

##### 8. `./server/config.ts` (Create)
*   **Type / Scope**: Modul Konfigurasi Server
*   **Proposed Changes**: Memuat dan memvalidasi variabel `.env` menggunakan `zod`, termasuk batas ukuran PDF `10 * 1024 * 1024` byte, *idle timeout* 60 menit, *absolute timeout* 8 jam, dan direktori penyimpanan lokal `./data/uploads/`.

##### 9. `./server/db/adapter.ts` (Create)
*   **Type / Scope**: Dual-Adapter Basis Data (Opsi C)
*   **Proposed Changes**: Mengimplementasikan antarmuka `DbAdapter` (`query`, `transaction`, `healthCheck`, `close`). Saat *startup*, mencoba koneksi `pg.Pool` ke PostgreSQL 18.6 jika `DATABASE_URL` terisi dan responsif (timeout 3 detik); jika gagal atau kosong, otomatis beralih ke `@electric-sql/pglite` persisten pada `./data/pglite` tanpa mengubah kode kueri SQL bisnis.

##### 10. `./server/db/migrations/001_init.sql` (Create)
*   **Type / Scope**: Skema DDL PostgreSQL Murni
*   **Proposed Changes**: Mendefinisikan 6 tabel inti MPSI (`roles`, `users`, `kategori`, `negara_mitra`, `nominasi`, `log_aktivitas`), tabel `user_sessions`, 2 *partial unique index* MOV-3 (`uq_nominasi_surat_nip_aktif`, `uq_nominasi_nip_kategori_tahun_aktif`), indeks pencarian MOV-2, dan trigger `trg_log_aktivitas_immutable` (*append-only*).

##### 11. `./server/db/migrate.ts`, `./server/db/seed.ts`, `./server/db/reset.ts` (Create)
*   **Type / Scope**: Skrip Bootstrap & Pemulihan Demo Lokal
*   **Proposed Changes**: Menyediakan perintah CLI idempoten untuk migrasi skema, pengisian data awal anonim (3 akun uji per peran dengan hash `crypto.scrypt`, 6 kategori beasiswa murni, direktori negara mitra bilateral/multilateral, 18 data nominasi lintas instansi & 4 tahap, serta berkas PDF contoh `%PDF-1.4` yang nyata di `./data/uploads/` dengan `sha256` cocok), dan reset bersih sebelum demo/uji.

##### 12. `./server/services/password.ts` & `./server/services/audit.ts` (Create)
*   **Type / Scope**: Layanan Keamanan Sandi & *Audit Trail*
*   **Proposed Changes**: `password.ts` mengimplementasikan `hashPassword` dan `verifyPassword` memakai `crypto.scryptSync` + `crypto.timingSafeEqual` bawaan Node.js v24 (tanpa build C++ native). `audit.ts` mengimplementasikan `recordAuditLog` *append-only* dengan penyaringan PII melalui `scrubSensitiveText`.

##### 13. `./server/services/pdfStorage.ts`, `./server/services/csvExport.ts`, `./server/services/endorsement.ts` (Create)
*   **Type / Scope**: Pipeline PDF, Ekspor CSV MOV-1, & Adapter Tahap 04
*   **Proposed Changes**: `pdfStorage.ts` menangani validasi *magic bytes* `%PDF-`, penyimpanan nama UUID di `./data/uploads/`, perhitungan `sha256`, dan penghapusan file sementara apabila transaksi DB batal. `csvExport.ts` menghasilkan CSV ber-UTF-8 BOM (`\uFEFF`), sanitasi *CSV formula injection* (`=`, `+`, `-`, `@`, `\t`, `\r`), serta format aman NIP 18 digit. `endorsement.ts` mengisolasi `EndorsementService` (`LocalSimulatedEndorsementAdapter`) untuk menerbitkan nomor `BSRE-SIM-YYYY-XXXXXX` beserta *SHA-256 Integrity Digest*.

##### 14. `./server/middleware/auth.ts` & `./server/middleware/security.ts` (Create)
*   **Type / Scope**: Middleware Autentikasi, RBAC, & Telemetri
*   **Proposed Changes**: Mengimplementasikan `requireAuth` (validasi cookie sesi `user_sessions` + perpanjangan *idle timeout*), `requireRole`, `correlationId`, `queryTimer` (menambahkan header `X-Query-Time-Ms` dan log peringatan > 500 ms), `publicTrackRateLimiter` (15 req/menit per IP), serta `errorHandler` terpusat (`23505` -> `409`, `LIMIT_FILE_SIZE` -> `413`, `zod` -> `422`).

##### 15. `./server/routes/{health,auth,publicTrack,dashboard,nominasi,kategori,negaraMitra,users,auditLogs}.ts` (Create)
*   **Type / Scope**: Pengendali Endpoint API REST
*   **Proposed Changes**: Mengimplementasikan seluruh rute API pada Bagian Technical Plan, termasuk *optimistic locking* (`row_version`) saat ubah/verifikasi/disposisi nominasi, deteksi peringatan lunak duplikat Nama+Instansi+Tahun, penghitungan KPI `DUPLICATE_BLOCKED` pada Dashboard, serta perlindungan agar Administrator tidak dapat menghapus dirinya sendiri atau menonaktifkan Admin aktif terakhir.

##### 16. `./server/app.ts` & `./server/index.ts` (Create)
*   **Type / Scope**: Pabrik Aplikasi Express & Entry Server
*   **Proposed Changes**: `app.ts` mengekspor `createApp(db)` secara terpisah untuk memudahkan pengujian integrasi Supertest tanpa konflik port; `index.ts` menjalankan inisialisasi `DbAdapter`, migrasi awal opsional, dan server HTTP lokal.

#### D. Antarmuka Frontend 100% Offline (`src/`)

##### 17. `./index.html`, `./src/main.tsx`, `./src/index.css`, `./src/App.tsx` (Create)
*   **Type / Scope**: Entry Aplikasi Frontend & Routing Terpisah
*   **Proposed Changes**: Mengimpor paket font lokal `@fontsource/public-sans` dan `@fontsource/plus-jakarta-sans` (tanpa Google Fonts CDN) serta mengatur rute `PublicLayout` (`/`, `/tentang`, `/masuk`) dan `InternalLayout` (`/app/*`) dengan proteksi pengalihan sesuai status login.

##### 18. `./src/lib/api.ts` & `./src/context/AuthContext.tsx` (Create)
*   **Type / Scope**: Klien HTTP Bertipe & Konteks Sesi
*   **Proposed Changes**: Membungkus `fetch` dengan `credentials: 'include'`, ekstraksi waktu kueri `X-Query-Time-Ms`, dan state pengguna terautentikasi dari `GET /api/auth/me` (tanpa tombol *role-switcher*).

##### 19. `./src/components/layout/PublicLayout.tsx`, `./src/components/layout/InternalLayout.tsx`, `./src/components/ui/*` (Create)
*   **Type / Scope**: Kerangka Portal Pemerintahan & Komponen UI Dasar
*   **Proposed Changes**: Menyediakan identitas resmi Biro KTLN Kemensetneg RI, navigasi kontekstual 8 menu MPSI + panel Admin `Manajemen Pengguna`, serta komponen UI aksesibel bergaya Shadcn UI (Button, Input, Select, Badge, Card, Portal Dialog, Tabs, Table, Alert).

##### 20. `./src/components/PublicTrackerCard.tsx` (Create)
*   **Type / Scope**: Komponen Pelacak Progres 4 Tahap Baca-Saja
*   **Proposed Changes**: Formulir publik dengan dua kolom wajib (`Nomor Surat Pengantar` dan `4 Digit Terakhir NIP`), menampilkan stepper 4 tahap, masker 14 digit NIP, catatan revisi tersanitasi, serta penanda eksplisit *Simulasi Pengesahan Elektronik Lokal (Pra-Integrasi BSrE-BSSN)*.

##### 21. `./src/components/nominasi/{NominasiTableView,AgencyGroupedView,NominasiFormModal,VerifikasiDisposisiModal}.tsx` (Create)
*   **Type / Scope**: Komponen Kerja Inti Manajemen Nominasi
*   **Proposed Changes**:
    *   `NominasiTableView.tsx`: Tabel terpaginasi (`6 / 10 / Semua`), pencarian multi-parameter dengan tampilan indikator waktu kueri nyata (`ms`), dan tombol aksi sesuai RBAC.
    *   `AgencyGroupedView.tsx`: Kartu pengelompokan otomatis per instansi pengusul (MOV-1) + tombol `Ekspor CSV` per instansi maupun seluruh instansi.
    *   `NominasiFormModal.tsx`: Modal berbasis Portal untuk tambah/ubah nominasi dengan pilihan instansi baku, unggah PDF <= 10 MB, dan penanganan penolakan MOV-3 (`409`) maupun konfirmasi peringatan lunak.
    *   `VerifikasiDisposisiModal.tsx`: Modal kerja 3 tab — (1) Pratinjau PDF via `<iframe>` + Lembar Kendali, (2) *Checklist* 5 syarat + status revisi khusus `Verifikator`, (3) Disposisi `Baru`/`Diproses`/`Selesai` + penunjukan PIC + form konfirmasi ulang sandi Tahap 04 khusus `Pimpinan`.

##### 22. `./src/pages/{PublicBerandaPage,LoginPage,InternalBerandaPage,DashboardPage,ManajemenNominasiPage,KategoriPage,NegaraMitraPage,TentangPage,UsersAdminPage}.tsx` (Create)
*   **Type / Scope**: Halaman 8 Menu Utama & Panel Pengguna Admin
*   **Proposed Changes**: Mengimplementasikan seluruh halaman portal publik dan internal sesuai matriks hak akses RBAC tanpa meniadakan informasi kelembagaan Biro KTLN Kemensetneg RI.

#### E. Pengujian Otomatis & Pemetaan 47 Skenario *Black Box Testing* (`tests/`)

##### 23. `./tests/blackbox/01_beranda_tentang.test.ts` (Create — 5 Kasus Uji)
*   **Type / Scope**: Pengujian Modul Beranda (3) & Tentang (2)
*   **Proposed Changes**: Memverifikasi navigasi publik, tampilan ringkasan tugas internal sesuai peran, serta informasi tata kelola SPBE dan UU PDP pada halaman Tentang.

##### 24. `./tests/blackbox/02_auth_rbac_logout.test.ts` (Create — 7 Kasus Uji)
*   **Type / Scope**: Pengujian Masuk/Login 3 Peran (5) & Keluar/Logout (2)
*   **Proposed Changes**: Memverifikasi login 3 peran (`ADMIN`, `VERIFIKATOR`, `PIMPINAN`), penolakan sandi salah (`401`), penolakan lintas otorisasi (`403`), serta penghancuran sesi di `user_sessions` saat logout.

##### 25. `./tests/blackbox/03_dashboard.test.ts` (Create — 4 Kasus Uji)
*   **Type / Scope**: Pengujian Modul Dashboard Statistik
*   **Proposed Changes**: Memverifikasi akurasi strip KPI real-time, distribusi 6 kategori murni beasiswa, strip 3 status disposisi, dan daftar *audit log* terbaru.

##### 26. `./tests/blackbox/04_nominasi_pdf_workflow.test.ts` (Create — 8 Kasus Uji)
*   **Type / Scope**: Pengujian Manajemen Nominasi, PDF, Verifikasi, & Disposisi
*   **Proposed Changes**: Memverifikasi tambah metadata, validasi ukuran/format PDF (`%PDF-`, <= 10 MB, tolak `413`/`422`), pratinjau/detail PDF terautentikasi, siklus revisi *in-place*, checklist 5 syarat, disposisi + eksekusi Tahap 04 SHA-256 oleh Pimpinan, *soft delete* khusus Admin, serta penolakan mutasi `log_aktivitas` oleh trigger DB.

##### 27. `./tests/blackbox/05_kategori_negara_users.test.ts` (Create — 9 Kasus Uji)
*   **Type / Scope**: Pengujian Kategori (4), Negara Mitra (5), & Pengaman Admin
*   **Proposed Changes**: Memverifikasi CRUD master `Kategori` (6 skema beasiswa) & `Negara Mitra` (Bilateral/Multilateral) khusus Admin, penolakan ubah bagi non-Admin, serta proteksi larangan hapus diri sendiri/Admin terakhir pada manajemen pengguna.

##### 28. `./tests/blackbox/06_anti_duplikasi_mov3.test.ts` (Create — 8 Kasus Uji)
*   **Type / Scope**: Pengujian Khusus Validasi Anti-Duplikasi MOV-3
*   **Proposed Changes**: Menguji blokir `Nomor Surat + NIP`, mengizinkan surat pengantar kolektif (1 nomor surat untuk banyak NIP), blokir aktif `NIP + Kategori + Tahun`, izin pengajuan ulang setelah `DITOLAK`/`DIBATALKAN`, izin edit entri `PERLU_REVISI`, peringatan lunak Nama+Instansi+Tahun, serta kenaikan KPI `Duplikasi Dicegah`.

##### 29. `./tests/blackbox/07_filter_pencarian_csv_tracker.test.ts` (Create — 6 Kasus Uji)
*   **Type / Scope**: Pengujian Khusus Pencarian MOV-2, Pemisahan Instansi & CSV MOV-1, serta Pelacak Publik
*   **Proposed Changes**: Memverifikasi akurasi pencarian & filter multi-parameter dengan waktu < 1 menit, pemisahan berkas per instansi + ekspor CSV ber-UTF-8 BOM aman *formula injection*, serta pelacak publik 4 tahap (wajib `Nomor Surat + 4 Digit Akhir NIP`, masker 14 digit `**************1003`, pesan `404` seragam, dan *rate limit* `429`).

### Verification Plan

*   **Compilation & Type Checking:** Jalankan `npm run typecheck` (`tsc --noEmit` pada konfigurasi frontend dan backend) serta `npm run build` (`vite build`) hingga lulus tanpa kesalahan tipe atau peringatan build.
*   **Database Dual-Adapter Verification:** Jalankan `npm run db:reset && npm run db:migrate && npm run db:seed` baik pada mode `PGlite` (tanpa `DATABASE_URL`) maupun PostgreSQL 18.6 lokal (dengan `DATABASE_URL` aktif), serta uji bahwa perintah `UPDATE` dan `DELETE` pada `log_aktivitas` ditolak oleh trigger PostgreSQL.
*   **Black Box Test Suite (47 Cases):** Jalankan `npm run test:blackbox` (Vitest + Supertest) dan verifikasi seluruh **47 dari 47 kasus uji** berstatus `PASSED` (100%) dengan header `X-Query-Time-Ms` < 60.000 ms.
*   **Offline & Browser Verification:** Uji seluruh 8 menu utama dan pratinjau PDF di peramban Chrome/Edge saat kondisi *Airplane Mode* (tanpa internet), konfirmasi `GET /api/health` mengembalikan status sehat, dan pastikan tab Network DevTools tidak mencatat satu pun permintaan ke domain eksternal.

--------------------------------------------------------------------------------

*Drafted with EGM*
