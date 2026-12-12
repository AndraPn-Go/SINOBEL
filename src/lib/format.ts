export function formatDateTimeId(value: string | null | undefined): string {
  if (!value) {
    return 'Belum tercatat';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function parseValidTahunAnggaran(raw: string | undefined): string | null {
  const trimmed = raw?.trim() ?? '';
  if (!/^\d{4}$/.test(trimmed)) {
    return null;
  }
  const year = Number.parseInt(trimmed, 10);
  if (year < 2020 || year > 2100) {
    return null;
  }
  return trimmed;
}
