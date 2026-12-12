# SINOBEL (Sistem Informasi Nominasi dan Verifikasi Beasiswa Luar Negeri)

Aplikasi web lokal 100% offline untuk pengelolaan nominasi beasiswa dan pelatihan luar negeri Aparatur Sipil Negara (ASN) pada Biro Kerja Sama Teknik Luar Negeri (KTLN), Kementerian Sekretariat Negara Republik Indonesia. Dikembangkan sebagai proyek mata kuliah Manajemen Proyek Sistem Informasi (MPSI) Semester 5, Universitas Buana Perjuangan Karawang.

## Fitur Utama & Kepatuhan Arsitektur

- **100% Offline & Zero-CDN Frontend:** Seluruh tipografi (`@fontsource/public-sans`, `@fontsource/plus-jakarta-sans`), ikon (`lucide-react`), dan aset antarmuka dibundel secara lokal tanpa permintaan jaringan eksternal.
- **Navigasi Terstruktur (8 Menu MPSI + Administrasi Pengguna):**
  - Portal Publik: `Beranda` (pelacakan publik 4 tahap + 6 skema beasiswa murni), `Tentang`, dan `Masuk` (bertukar kontekstual dengan `Keluar` saat terautentikasi).
  - Ruang Kerja Internal (`/app`): `Beranda`, `Dashboard`, `Manajemen Nominasi`, `Kategori`, `Negara Mitra`, `Tentang`, serta `Manajemen Pengguna` khusus peran `ADMIN`.
- **RBAC 3 Peran Internal (`ADMIN`, `VERIFIKATOR`, `PIMPINAN`):**
  - Autentikasi berbasis sesi server (`user_sessions`) menggunakan cookie `HttpOnly; SameSite=Lax`, masa diam 60 menit / batas absolut 8 jam, dan hashing kata sandi `crypto.scrypt` + `crypto.timingSafeEqual`.
  - Tidak ada pengalih peran (*role-switcher*) pada header demi menjaga integritas pemisahan wewenang.
- **6 Skema Murni Beasiswa & Pelatihan Luar Negeri ASN:**
  - `Beasiswa Magister Bilateral`
  - `Beasiswa Doktoral Bilateral`
  - `Beasiswa Multilateral`
  - `Short Course & Pelatihan Teknis`
  - `Fellowship & Riset Internasional`
  - `Pelatihan Kepemimpinan Global`
- **Dual-Adapter Basis Data (PostgreSQL 18.6 + `@electric-sql/pglite` Fallback):**
  - Menghubungkan ke PostgreSQL 18.6 lokal apabila `DATABASE_URL` terisi dan aktif, serta melakukan fallback otomatis ke `@electric-sql/pglite` (`./data/pglite`) tanpa Docker apabila PostgreSQL belum berjalan atau `DATABASE_URL` dikosongkan.
- **Unggah & Pratinjau PDF Terisolasi:**
  - Maksimal 1 berkas PDF gabungan berukuran hingga 10 MB (`10485760` byte) per nominasi, divalidasi dengan magic bytes `%PDF-`, disimpan di luar webroot (`./data/uploads/<uuid>.pdf`) beserta hash SHA-256, dan disajikan hanya melalui rute terautentikasi dengan header `X-Content-Type-Options: nosniff`.
- **Kepatuhan MOV-1, MOV-2, MOV-3, UU PDP No. 27/2022, dan Tahap 04 `OFFLINE_SIMULATION`:**
  - **MOV-1 (Ekspor CSV):** Menyertakan UTF-8 BOM (`\uFEFF`), menetralkan awalan formula berbahaya (`=`, `+`, `-`, `@`, `\t`, `\r`), menjaga format NIP, dan mencatat event `CSV_EXPORTED`.
  - **MOV-2 (Pencarian & Telemetri):** Query terindeks PostgreSQL dengan header respon `X-Query-Time-Ms`.
  - **MOV-3 (Kebijakan Nol Duplikasi):** Indeks unik parsial pada `(nomor_surat_norm, nip_peserta)` dan `(nip_peserta, kategori_id, tahun_anggaran)` untuk berkas aktif, menolak duplikasi keras dengan `409` dan mencatat `DUPLICATE_BLOCKED`.
  - **UU PDP No. 27/2022:** Penyamaran 14 digit awal NIP (`**************XXXX`) baik pada tampilan petugas maupun pelacak publik; pelacak publik mewajibkan pasangan tepat `nomor_surat` + `nip_last4`, mengembalikan `404 Data tidak ditemukan` secara seragam, dan dibatasi 15 permintaan/menit/IP.
  - **Tahap 04 (`DISAHKAN`):** Diberi label eksplisit `OFFLINE_SIMULATION` (*Simulasi Pengesahan Elektronik Lokal (Pra-Integrasi BSrE-BSSN)*), hanya dapat dijalankan oleh `PIMPINAN` dengan konfirmasi ulang kata sandi dan pencatatan digest SHA-256 ke tabel `log_aktivitas` yang bersifat append-only (dilindungi trigger database `BEFORE UPDATE OR DELETE`).

## Prasyarat & Pengaturan Lingkungan (`.env`)

- Node.js `v24.11.1` (atau Node.js 22+/24+) dan npm `11.6.2`
- Opsional: PostgreSQL `18.6` lokal (atau biarkan kosong untuk menggunakan fallback otomatis `@electric-sql/pglite`)

Salin `.env.example` menjadi `.env` di direktori akar proyek:

```powershell
Copy-Item .env.example .env
```

Kunci konfigurasi pada `.env`:

```env
PORT=4000
# Kosongkan DATABASE_URL untuk fallback otomatis ke PGlite lokal,
# atau isi connection string PostgreSQL 18.6 lokal:
# DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/sinobel
DATABASE_URL=
DB_DRIVER=auto
DB_FALLBACK_PGLITE=true
PGLITE_DATA_DIR=./data/pglite
UPLOAD_DIR=./data/uploads
SESSION_SECRET=sinobel-local-dev-secret-ganti-di-lingkungan-produksi
```

- Untuk memakai **PostgreSQL 18.6 lokal**, buat database `sinobel`, isi `DATABASE_URL=postgresql://postgres:<password>@127.0.0.1:5432/sinobel`, dan pastikan `DB_DRIVER=auto` (atau `pg`).
- Untuk mode **100% lokal tanpa server DB terpisah**, biarkan `DATABASE_URL=` kosong atau set `DB_DRIVER=pglite`; data tersimpan di `./data/pglite` dan lampiran PDF di `./data/uploads`.

## Instalasi & Inisialisasi Basis Data

```powershell
npm install
npm run db:migrate
npm run db:seed
```

Untuk mengulang skema, menghapus PDF sementara, dan mengisi ulang seluruh data demo secara bersih:

```powershell
npm run db:reset
```

## Menjalankan Aplikasi Secara Lokal

Jalankan backend Express (`127.0.0.1:4000`) dan frontend Vite (`localhost:5173`) bersamaan:

```powershell
npm run dev
```

Kemudian buka `http://localhost:5173` pada browser lokal. Endpoint kesehatan API tersedia di `/api/health` (mengembalikan status `ok: true` serta driver aktif `pg` atau `pglite`).

## Akun Demo & Alur Pengujian 3 Profil Browser

Data benih (`server/db/seed.ts`) menyediakan 4 akun internal berikut:

| Peran (`RBAC`) | Username | Kata Sandi | Nama Petugas | Jabatan |
|---|---|---|---|---|
| `ADMIN` | `admin` | `AdminKtln!2026` | Raden Bagus Pratama | Administrator Sistem Biro KTLN |
| `VERIFIKATOR` | `verifikator1` | `VerifKtln!2026` | Siti Rahmawati | Analis Kerja Sama Teknik Luar Negeri |
| `VERIFIKATOR` | `verifikator2` | `VerifKtln!2026` | Dimas Nugroho | Staf Verifikasi Beasiswa Luar Negeri |
| `PIMPINAN` | `pimpinan` | `PimpinanKtln!2026` | Drs. Hendra Wijaya, M.Si. | Kepala Biro KTLN |

**Panduan Demo Live RBAC dengan 3 Profil Browser:**
Karena SINOBEL secara sengaja **tidak** menyediakan *role-switcher* di header (sesi terikat pada cookie `HttpOnly` per pengguna), gunakan 3 jendela/profil browser terpisah untuk mendemonstrasikan alur kerja lintas peran secara bersamaan tanpa keluar-masuk akun:

1. **Profil Browser 1 (`ADMIN`):** Masuk sebagai `admin` (`AdminKtln!2026`) untuk mengelola master 6 skema `Kategori`, direktori `Negara Mitra`, akun internal (`Manajemen Pengguna`), serta meninjau `Log Audit Sistem`.
2. **Profil Browser 2 (`VERIFIKATOR`):** Masuk sebagai `verifikator1` (`VerifKtln!2026`) untuk membuat usulan nominasi, menguji deteksi duplikasi MOV-3, mengunggah PDF, mengekspor CSV (MOV-1), memverifikasi 5 syarat administrasi, serta menindaklanjuti disposisi PIC.
3. **Profil Browser 3 (`PIMPINAN`):** Masuk sebagai `pimpinan` (`PimpinanKtln!2026`) untuk memantau KPI Dashboard, menerbitkan disposisi kepada PIC Verifikator, dan melakukan Pengesahan Tahap 04 (`OFFLINE_SIMULATION`) dengan konfirmasi ulang kata sandi.
4. **Tab Publik (Tanpa Login):** Buka `http://localhost:5173/` untuk menguji pelacak publik 4 tahap menggunakan Nomor Surat dan 4 digit terakhir NIP peserta (misalnya `B-101/KTLN/SETNEG/2026` + `1001` atau `1024/-082.74/2026` + `2011`).

## Verifikasi, Build, & Pengujian (Unit + 47 Kasus Black Box)

Jalankan pemeriksaan tipe, build produksi, serta seluruh pengujian unit dan Black Box:

```powershell
npm run typecheck
npm run build
npm run test:unit
npm run test:blackbox
npm test
```

Rincian 7 berkas pengujian Black Box (47 kasus uji):

1. `tests/blackbox/01_beranda_tentang.test.ts` (5 kasus): Portal publik, daftar 6 kategori murni, halaman Tentang, kesehatan API, dan penolakan akses tanpa sesi.
2. `tests/blackbox/02_auth_rbac_logout.test.ts` (7 kasus): Login, sesi `HttpOnly`, validasi RBAC 3 peran, dan invalidasi sesi langsung setelah logout.
3. `tests/blackbox/03_dashboard.test.ts` (4 kasus): Agregasi KPI dashboard, `DUPLICATE_BLOCKED`, distribusi kategori, negara teratas, dan log audit terbaru.
4. `tests/blackbox/04_nominasi_pdf_workflow.test.ts` (8 kasus): Pembuatan nominasi, validasi PDF `%PDF-`, optimistic locking (`row_version`), verifikasi 5 syarat, disposisi PIC, pengesahan `OFFLINE_SIMULATION`, serta penolakan/pembatalan.
5. `tests/blackbox/05_kategori_negara_users.test.ts` (9 kasus): CRUD master kategori & negara mitra oleh `ADMIN`, pembatasan baca-saja non-admin, manajemen pengguna, proteksi diri admin, dan `LAST_ADMIN_PROTECTED`.
6. `tests/blackbox/06_anti_duplikasi_mov3.test.ts` (8 kasus): Blokir duplikasi keras MOV-3, peringatan lunak, pembersihan berkas PDF yatim (*orphan cleanup*) saat DB gagal, dan pengajuan ulang pasca `DITOLAK`.
7. `tests/blackbox/07_filter_pencarian_csv_tracker.test.ts` (6 kasus): Pencarian terindeks MOV-2 (`X-Query-Time-Ms`), ringkasan per instansi, ekspor CSV aman injeksi formula (MOV-1), dan pelacakan publik 4 tahap UU PDP beserta rate limit.
