import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { calculateDailyGoal, validateHydrationLogInput } from '../services/hydrationService';
import { recalculateAndStoreDailyTeamScore } from '../services/teamScoreService';
import { HttpError } from '../middleware/errorHandler';

/**
 * Safely migrates legacy LocalStorage hydration logs once without duplicating existing SQLite records.
 */
export function createMigrationController(db: Database.Database) {
  return {
    migrateLocalState: (req: Request, res: Response, next: NextFunction) => {
      try {
        const { userId, user, waterLogs, caffeineLogs } = req.body ?? {};
        const targetUserId = typeof userId === 'string' && userId.trim() ? userId.trim() : 'user-aarav';

        const existingUser = db
          .prepare('SELECT id, weight FROM Users WHERE id = ?')
          .get(targetUserId) as { id: string; weight: number } | undefined;

        if (!existingUser) {
          throw new HttpError(404, 'Target user account does not exist for migration.');
        }

        let importedLogsCount = 0;

        const tx = db.transaction(() => {
          // Optionally sync user weight if valid and changed
          if (user && typeof user.weightKg === 'number' && user.weightKg >= 30 && user.weightKg <= 250) {
            const safeWeight = Math.round(user.weightKg);
            const newGoal = calculateDailyGoal(safeWeight);
            db.prepare('UPDATE Users SET weight = ?, daily_goal = ? WHERE id = ?').run(
              safeWeight,
              newGoal,
              targetUserId,
            );
          }

          const checkDuplicate = db.prepare(
            'SELECT id FROM HydrationLogs WHERE id = ? OR (user_id = ? AND logged_at = ? AND amount_ml = ?)',
          );
          const insertLog = db.prepare(
            `
            INSERT INTO HydrationLogs (id, user_id, amount_ml, drink_type, label, logged_at)
            VALUES (?, ?, ?, ?, ?, ?)
            `,
          );

          if (Array.isArray(waterLogs)) {
            for (const entry of waterLogs) {
              if (!entry || typeof entry !== 'object') continue;
              const logId = typeof entry.id === 'string' ? entry.id.slice(0, 80) : `mig-w-${Date.now()}`;
              const timestamp =
                typeof entry.timestamp === 'string' ? entry.timestamp : new Date().toISOString();
              const validation = validateHydrationLogInput(entry.amountMl, entry.source || 'water');
              if (!validation.valid) continue;

              const dup = checkDuplicate.get(logId, targetUserId, timestamp, validation.amountMl);
              if (dup) continue;

              const label =
                typeof entry.label === 'string' && entry.label.trim()
                  ? entry.label.trim().slice(0, 60)
                  : 'Migrated Water Log';
              insertLog.run(logId, targetUserId, validation.amountMl, validation.drinkType, label, timestamp);
              importedLogsCount += 1;
            }
          }

          if (Array.isArray(caffeineLogs)) {
            for (const entry of caffeineLogs) {
              if (!entry || typeof entry !== 'object') continue;
              const logId = typeof entry.id === 'string' ? entry.id.slice(0, 80) : `mig-c-${Date.now()}`;
              const timestamp =
                typeof entry.timestamp === 'string' ? entry.timestamp : new Date().toISOString();
              const drinkType = entry.drinkType === 'energy-drink' ? 'energy-drink' : 'coffee';

              const dup = checkDuplicate.get(logId, targetUserId, timestamp, 200);
              if (dup) continue;

              const label =
                typeof entry.label === 'string' && entry.label.trim()
                  ? entry.label.trim().slice(0, 60)
                  : 'Migrated Caffeine Log';
              insertLog.run(logId, targetUserId, 200, drinkType, label, timestamp);
              importedLogsCount += 1;
            }
          }

          const membership = db
            .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ? LIMIT 1')
            .get(targetUserId) as { team_id: string } | undefined;
          if (membership) {
            recalculateAndStoreDailyTeamScore(db, membership.team_id);
          }
        });

        tx();

        res.json({
          migrated: true,
          importedLogsCount,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
