import { maskNipOfficer, scrubSensitiveText } from '../../shared/privacy';
import type { NominasiDTO } from '../../shared/types';

// Neutralize leading formula triggers (=, +, -, @, \t, \r) including whitespace-padded triggers.
const FORMULA_TRIGGER_REGEX = /^[\t\r ]*[=+\-@]|^[\t\r]/;

export type CsvExportRow = Pick<
  NominasiDTO,
  | 'nomor_surat'
  | 'tanggal_surat'
  | 'tahun_anggaran'
  | 'instansi_pengusul'
  | 'nama_peserta'
  | 'jabatan_peserta'
  | 'perihal'
  | 'status_alur'
  | 'disposisi_status'
  | 'pengesahan_nomor'
  | 'pengesahan_mode'
  | 'endorsed_at'
  | 'updated_at'
> & {
  nip_peserta_masked?: string;
  nip_peserta?: string;
  kategori_nama?: string;
  kategori_kode?: string;
  negara_nama?: string;
  negara_kode?: string;
  pic_name?: string | null;
};

const CSV_HEADERS = [
  'Nomor Surat',
  'Tanggal Surat',
  'Tahun Anggaran',
  'Instansi Pengusul',
  'Nama Peserta',
  'NIP Peserta (Tersamar)',
  'Jabatan Peserta',
  'Kategori Program',
  'Negara Mitra',
  'Perihal',
  'Status Alur',
  'Status Disposisi',
  'PIC Disposisi',
  'Nomor Pengesahan',
  'Mode Pengesahan',
  'Waktu Pengesahan',
  'Pembaruan Terakhir',
] as const;

export function sanitizeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) {
    return '';
  }

  let value = scrubSensitiveText(String(raw));
  if (FORMULA_TRIGGER_REGEX.test(value)) {
    value = `'${value}`;
  }

  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Builds an Excel-safe UTF-8 BOM CSV for single-agency or multi-agency MOV-1 export.
 * Never exposes raw 18-digit NIPs and neutralizes formula injection triggers.
 */
export function buildAgencyCsv(rows: CsvExportRow[]): string {
  const headerLine = CSV_HEADERS.map((h) => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => {
    const maskedNip =
      row.nip_peserta_masked ?? (row.nip_peserta ? maskNipOfficer(row.nip_peserta) : '');
    const cells = [
      row.nomor_surat,
      row.tanggal_surat,
      row.tahun_anggaran,
      row.instansi_pengusul,
      row.nama_peserta,
      maskedNip,
      row.jabatan_peserta,
      row.kategori_nama ?? row.kategori_kode ?? '',
      row.negara_nama ?? row.negara_kode ?? '',
      row.perihal,
      row.status_alur,
      row.disposisi_status,
      row.pic_name ?? '',
      row.pengesahan_nomor ?? '',
      row.pengesahan_mode ?? '',
      row.endorsed_at ?? '',
      row.updated_at,
    ];
    return cells.map((cell) => sanitizeCsvCell(cell)).join(',');
  });

  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}\r\n`;
}
