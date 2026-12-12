import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { scrubSensitiveText } from '../../shared/privacy';
import type { ApiErrorEnvelope, AuthUserDTO } from '../../shared/types';

declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
      authUser?: AuthUserDTO;
      sessionTokenHash?: string;
    }
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function correlationId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-correlation-id')?.trim();
  const id = incoming && UUID_REGEX.test(incoming) ? incoming : randomUUID();
  req.correlationId = id;
  res.setHeader('X-Correlation-Id', id);
  next();
}

export function recordQueryTimingHeader(res: Response, startMs: number, label = 'query'): number {
  const elapsedMs = Math.round((performance.now() - startMs) * 100) / 100;
  if (!res.headersSent) {
    res.setHeader('X-Query-Time-Ms', String(elapsedMs));
  }
  if (elapsedMs > 500) {
    console.warn(`[MOV-2] Slow ${label}: ${elapsedMs}ms (> 500ms threshold)`);
  }
  return elapsedMs;
}

export function queryTimer(req: Request, res: Response, next: NextFunction): void {
  const startMs = performance.now();
  const origWriteHead = res.writeHead.bind(res) as typeof res.writeHead;

  res.writeHead = function patchedWriteHead(...args: Parameters<typeof res.writeHead>) {
    if (!res.getHeader('X-Query-Time-Ms')) {
      recordQueryTimingHeader(res, startMs, `${req.method} ${req.originalUrl}`);
    }
    return origWriteHead(...args);
  } as typeof res.writeHead;

  next();
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export function createRateLimiter(maxPerMinute: number, windowMs = 60_000): RequestHandler {
  const buckets = new Map<string, RateLimitBucket>();

  return (req, res, next) => {
    const now = Date.now();
    if (buckets.size > 1000) {
      for (const [key, bucket] of buckets.entries()) {
        if (now >= bucket.resetAt) {
          buckets.delete(key);
        }
      }
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const current = buckets.get(clientIp);

    if (!current || now >= current.resetAt) {
      buckets.set(clientIp, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    current.count += 1;
    if (current.count > maxPerMinute) {
      const retryAfterSec = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(
        new AppError(
          429,
          'RATE_LIMITED',
          'Batas permintaan terlampaui. Silakan tunggu beberapa saat sebelum mencoba kembali.',
        ),
      );
      return;
    }

    next();
  };
}

function getPgErrorCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null) {
    if ('code' in err && typeof (err as { code?: unknown }).code === 'string') {
      return (err as { code: string }).code;
    }
    if ('cause' in err) {
      return getPgErrorCode((err as { cause?: unknown }).cause);
    }
  }
  return undefined;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const cid = req.correlationId ?? randomUUID();

  let statusCode = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Terjadi kesalahan internal pada server.';
  let details: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    code = err.code;
    message = scrubSensitiveText(err.message);
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 422;
    code = 'VALIDATION_ERROR';
    message = 'Data masukan tidak valid.';
    details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: scrubSensitiveText(issue.message),
    }));
  } else if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      statusCode = 413;
      code = 'FILE_TOO_LARGE';
      message = 'Ukuran berkas PDF melebihi batas maksimal 10 MB.';
    } else {
      statusCode = 400;
      code = 'UPLOAD_ERROR';
      message = scrubSensitiveText(err.message || 'Gagal mengunggah berkas.');
    }
  } else if (getPgErrorCode(err) === '23505') {
    statusCode = 409;
    code = 'CONFLICT';
    message = 'Data duplikat terdeteksi pada basis data.';
  } else if (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: unknown }).status === 400
  ) {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Format payload JSON tidak valid.';
  } else {
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error(`[${cid}] Unhandled error:`, scrubSensitiveText(rawMsg));
  }

  const envelope: ApiErrorEnvelope = {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      correlationId: cid,
    },
  };

  res.status(statusCode).json(envelope);
}
