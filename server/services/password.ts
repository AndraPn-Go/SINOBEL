import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT_KEY_LENGTH = 64;
const SALT_BYTES = 16;
const HASH_PREFIX = 'scrypt';

export function hashPassword(plain: string): string {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derived = scryptSync(plain, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `${HASH_PREFIX}$${salt}$${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3) {
    return false;
  }

  const [prefix, salt, storedHex] = parts;
  if (prefix !== HASH_PREFIX || !salt || !storedHex) {
    return false;
  }

  try {
    const storedBuf = Buffer.from(storedHex, 'hex');
    if (storedBuf.length !== SCRYPT_KEY_LENGTH) {
      return false;
    }
    const derivedBuf = scryptSync(plain, salt, SCRYPT_KEY_LENGTH);
    return timingSafeEqual(derivedBuf, storedBuf);
  } catch {
    return false;
  }
}
