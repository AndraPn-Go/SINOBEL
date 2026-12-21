import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RequestHandler } from 'express';
import multer from 'multer';
import { MAX_AVATAR_BYTES } from '../../shared/constants';
import { AppError } from '../middleware/security';

const SAFE_AVATAR_KEY_REGEX = /^[a-zA-Z0-9._-]+$/;

type AllowedAvatarMime = 'image/jpeg' | 'image/png' | 'image/webp';

const MIME_TO_EXT: Record<AllowedAvatarMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function resolveAvatarsDir(uploadDir: string): string {
  return path.resolve(uploadDir, 'avatars');
}

export function resolveSafeAvatarPath(uploadDir: string, storageKey: string): string {
  const trimmedKey = storageKey.trim();
  if (
    !trimmedKey ||
    !SAFE_AVATAR_KEY_REGEX.test(trimmedKey) ||
    trimmedKey.includes('..') ||
    path.basename(trimmedKey) !== trimmedKey
  ) {
    throw new AppError(400, 'INVALID_AVATAR_PATH', 'Kunci berkas foto profil tidak valid.');
  }

  const avatarsDir = resolveAvatarsDir(uploadDir);
  const resolvedFile = path.resolve(avatarsDir, trimmedKey);
  if (!resolvedFile.startsWith(`${avatarsDir}${path.sep}`)) {
    throw new AppError(
      400,
      'INVALID_AVATAR_PATH',
      'Lokasi foto profil berada di luar direktori aman.',
    );
  }

  return resolvedFile;
}

export function detectImageMimeFromBytes(buffer: Buffer): AllowedAvatarMime | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function saveValidatedAvatar(
  uploadDir: string,
  buffer: Buffer | undefined,
): Promise<{ storageKey: string; mime: AllowedAvatarMime }> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'AVATAR_REQUIRED', 'Berkas foto profil wajib dipilih.');
  }
  if (buffer.length > MAX_AVATAR_BYTES) {
    throw new AppError(413, 'AVATAR_TOO_LARGE', 'Ukuran foto profil maksimal 2 MB.');
  }

  const mime = detectImageMimeFromBytes(buffer);
  if (!mime) {
    throw new AppError(
      422,
      'INVALID_AVATAR_FORMAT',
      'Foto profil harus berupa gambar JPG, PNG, atau WebP yang valid.',
    );
  }

  const avatarsDir = resolveAvatarsDir(uploadDir);
  await fs.promises.mkdir(avatarsDir, { recursive: true });
  const storageKey = `${randomUUID()}.${MIME_TO_EXT[mime]}`;
  const targetPath = resolveSafeAvatarPath(uploadDir, storageKey);
  await fs.promises.writeFile(targetPath, buffer);

  return { storageKey, mime };
}

export async function deleteAvatarByKeyQuietly(
  uploadDir: string,
  storageKey: string | null | undefined,
): Promise<void> {
  if (!storageKey) return;
  try {
    const filePath = resolveSafeAvatarPath(uploadDir, storageKey);
    await fs.promises.unlink(filePath);
  } catch {
    // Ignore ENOENT or invalid key cleanup failures
  }
}

export function createAvatarUploadMiddleware(): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_AVATAR_BYTES,
      files: 1,
    },
  });

  return upload.single('avatar');
}
