import cors from 'cors';
import express from 'express';
import type Database from 'better-sqlite3';
import { globalErrorHandler, jsonSyntaxErrorHandler } from './middleware/errorHandler';
import { createApiRouter } from './routes/apiRoutes';

export function createApp(db: Database.Database): express.Express {
  const app = express();

  // Trust proxy headers when behind AI Studio / Cloud Run reverse proxy
  app.set('trust proxy', 1);

  const allowedOrigins = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    process.env.APP_URL,
  ].filter(Boolean) as string[];

  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow same-origin requests (no Origin header) and local/configured dev origins
        if (!origin || allowedOrigins.includes(origin) || origin.endsWith('.run.app')) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(jsonSyntaxErrorHandler);

  app.use('/api', createApiRouter(db));

  app.use(globalErrorHandler);

  return app;
}
