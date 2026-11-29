import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { getDashboardPayload } from '../services/queryService';
import { HttpError } from '../middleware/errorHandler';

export function createDashboardController(db: Database.Database) {
  return {
    getDashboard: (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = String(req.params.userId || '').trim();
        const payload = getDashboardPayload(db, userId);
        if (!payload) {
          throw new HttpError(404, 'User not found.');
        }

        res.json(payload);
      } catch (err) {
        next(err);
      }
    },
  };
}

