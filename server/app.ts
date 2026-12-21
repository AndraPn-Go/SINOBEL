import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { AppConfig } from './config';
import type { DbAdapter } from './db/adapter';
import { AppError, correlationId, errorHandler } from './middleware/security';
import { createAlumniRouter } from './routes/alumni';
import { createAuditLogsRouter } from './routes/auditLogs';
import { createAuthRouter } from './routes/auth';
import { createDashboardRouter } from './routes/dashboard';
import { createHealthRouter } from './routes/health';
import { createKategoriRouter } from './routes/kategori';
import { createNegaraMitraRouter } from './routes/negaraMitra';
import { createNominasiRouter } from './routes/nominasi';
import { createNotifikasiRouter } from './routes/notifikasi';
import { createPesertaRouter } from './routes/peserta';
import { createPublicTrackRouter } from './routes/publicTrack';
import { createUsersRouter } from './routes/users';

export function createApp(db: DbAdapter, config: AppConfig): Express {
  const app = express();

  app.disable('x-powered-by');
  app.locals.db = db;
  app.locals.config = config;

  app.use(correlationId);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use('/api/health', createHealthRouter(db, config));
  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/public', createPublicTrackRouter(db));
  app.use('/api/dashboard', createDashboardRouter(db));
  app.use('/api/kategori', createKategoriRouter(db));
  app.use('/api/negara-mitra', createNegaraMitraRouter(db));
  app.use('/api/alumni', createAlumniRouter(db));
  app.use('/api/notifikasi', createNotifikasiRouter(db));
  app.use('/api/nominasi', createNominasiRouter(db, config));
  app.use('/api/peserta', createPesertaRouter(db, config));
  app.use('/api/users', createUsersRouter(db));
  app.use('/api/audit-logs', createAuditLogsRouter(db));

  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Endpoint API tidak ditemukan.'));
  });

  app.use(errorHandler);

  return app;
}
