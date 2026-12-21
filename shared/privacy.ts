const NIP_MASK_PREFIX = '**************';
const FULL_NIP_FALLBACK_MASK = '******************';
const EIGHTEEN_DIGIT_NIP_REGEX = /\b\d{18}\b/g;

function maskFirstFourteenDigits(nip: string): string {
  const normalized = nip.trim();
  if (normalized.length < 4) {
    return FULL_NIP_FALLBACK_MASK;
  }
  const last4 = normalized.slice(-4);
  return `${NIP_MASK_PREFIX}${last4}`;
}

export function maskNipPublic(nip: string): string {
  return maskFirstFourteenDigits(nip);
}

export function maskNipOfficer(nip: string | null | undefined): string {
  if (!nip || !nip.trim()) {
    return '-';
  }
  return maskFirstFourteenDigits(nip);
}

export function scrubSensitiveText(text: string): string {
  if (!text) return '';
  return text.replace(EIGHTEEN_DIGIT_NIP_REGEX, (match) => maskFirstFourteenDigits(match));
}

export function normalizeNomorSurat(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}
