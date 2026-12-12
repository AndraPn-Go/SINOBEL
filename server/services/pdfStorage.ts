import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, RequestHandler } from 'express';
import multer from 'multer';
import { MAX_PDF_BYTES } from '../../shared/constants';
import type { AppConfig } from '../config';
import { AppError } from '../middleware/security';

const PDF_MAGIC_HEADER = Buffer.from('%PDF-', 'ascii');
const SAFE_STORAGE_KEY_REGEX = /^[a-zA-Z0-9._-]+$/;

export interface StoredPdfMetadata {
  storageKey: string;
  originalName: string;
  sizeBytes: number;
  sha256: string;
  fullPath: string;
}

export function resolveSafePdfPath(uploadDir: string, storageKey: string): string {
  const trimmedKey = storageKey.trim();
  if (
    !trimmedKey ||
    !SAFE_STORAGE_KEY_REGEX.test(trimmedKey) ||
    trimmedKey.includes('..') ||
    path.basename(trimmedKey) !== trimmedKey
  ) {
    throw new AppError(400, 'INVALID_PDF_PATH', 'Kunci berkas PDF tidak valid.');
  }

  const resolvedDir = path.resolve(uploadDir);
  const resolvedFile = path.resolve(resolvedDir, trimmedKey);
  if (!resolvedFile.startsWith(`${resolvedDir}${path.sep}`)) {
    throw new AppError(400, 'INVALID_PDF_PATH', 'Lokasi berkas PDF berada di luar direktori aman.');
  }

  return resolvedFile;
}

export async function deletePdfFileQuietly(filePath: string | null | undefined): Promise<void> {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      // Ignore cleanup failures so primary error responses are never masked
    }
  }
}

export async function deletePdfByKeyQuietly(
  uploadDir: string,
  storageKey: string | null | undefined,
): Promise<void> {
  if (!storageKey) return;
  try {
    const filePath = resolveSafePdfPath(uploadDir, storageKey);
    await deletePdfFileQuietly(filePath);
  } catch {
    // Ignore invalid key during best-effort cleanup
  }
}

export function createPdfUploadMiddleware(fallbackConfig: AppConfig): RequestHandler {
  const resolveConfig = (req: Request): AppConfig =>
    (req.app.locals.config as AppConfig | undefined) ?? fallbackConfig;

  const storage = multer.diskStorage({
    destination(req, _file, cb) {
      try {
        const cfg = resolveConfig(req);
        fs.mkdirSync(cfg.uploadDir, { recursive: true });
        cb(null, cfg.uploadDir);
      } catch (err) {
        cb(err instanceof Error ? err : new Error(String(err)), '');
      }
    },
    filename(_req, _file, cb) {
      cb(null, `${randomUUID()}.pdf`);
    },
  });

  const maxBytes = fallbackConfig.maxPdfBytes || MAX_PDF_BYTES;
  const upload = multer({
    storage,
    limits: {
      fileSize: maxBytes,
      files: 1,
    },
  });

  return upload.single('pdf');
}

async function readMagicHeaderAndHash(filePath: string): Promise<{ header: Buffer; sha256: string }> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const headerChunks: Buffer[] = [];
    let headerBytesRead = 0;

    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk: string | Buffer) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      hash.update(buf);
      if (headerBytesRead < PDF_MAGIC_HEADER.length) {
        const needed = PDF_MAGIC_HEADER.length - headerBytesRead;
        const slice = buf.subarray(0, needed);
        headerChunks.push(slice);
        headerBytesRead += slice.length;
      }
    });
    stream.on('error', reject);
    stream.on('end', () => {
      resolve({
        header: Buffer.concat(headerChunks),
        sha256: hash.digest('hex'),
      });
    });
  });
}

export async function inspectAndValidatePdf(
  file: Express.Multer.File,
  maxPdfBytes: number = MAX_PDF_BYTES,
): Promise<StoredPdfMetadata> {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(file.path);
  } catch {
    throw new AppError(422, 'INVALID_PDF_FILE', 'Berkas PDF unggahan tidak dapat dibaca.');
  }

  if (stat.size <= 0) {
    throw new AppError(422, 'INVALID_PDF_FILE', 'Berkas PDF tidak boleh kosong.');
  }

  if (stat.size > maxPdfBytes) {
    throw new AppError(413, 'FILE_TOO_LARGE', 'Ukuran berkas PDF melebihi batas maksimal 10 MB.');
  }

  const { header, sha256 } = await readMagicHeaderAndHash(file.path);
  if (header.length < PDF_MAGIC_HEADER.length || !header.equals(PDF_MAGIC_HEADER)) {
    throw new AppError(
      422,
      'INVALID_PDF_FILE',
      'Berkas yang diunggah bukan dokumen PDF yang valid (%PDF-).',
    );
  }

  let decodedOriginalName = file.originalname || 'dokumen.pdf';
  if (/[^\x00-\x7F]/.test(decodedOriginalName)) {
    const utf8Candidate = Buffer.from(decodedOriginalName, 'latin1').toString('utf8');
    if (!utf8Candidate.includes('\uFFFD')) {
      decodedOriginalName = utf8Candidate;
    }
  }
  const rawBaseName = path.basename(decodedOriginalName);
  const sanitizedOriginalName =
    rawBaseName.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 255) || 'dokumen.pdf';

  return {
    storageKey: file.filename,
    originalName: sanitizedOriginalName,
    sizeBytes: stat.size,
    sha256,
    fullPath: file.path,
  };
}
