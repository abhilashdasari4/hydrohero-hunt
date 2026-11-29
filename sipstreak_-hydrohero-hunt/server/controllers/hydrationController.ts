import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { validateHydrationLogInput } from '../services/hydrationService';
import {
  getAllTeamsRanked,
  getDashboardPayload,
  getUserSevenDayHistory,
  getUserTodaySummary,
} from '../services/queryService';
import { recalculateAndStoreDailyTeamScore } from '../services/teamScoreService';
import { HttpError } from '../middleware/errorHandler';

export function createHydrationController(db: Database.Database) {
  return {
    getUserHydration: (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = String(req.params.userId || '').trim();
        const summary = getUserTodaySummary(db, userId);
        if (!summary) {
          throw new HttpError(404, 'User not found.');
        }
        res.json(summary);
      } catch (err) {
        next(err);
      }
    },

    logHydration: (req: Request, res: Response, next: NextFunction) => {
      try {
        const { userId, amountMl, drinkType, label } = req.body ?? {};

        if (typeof userId !== 'string' || !userId.trim()) {
          throw new HttpError(400, 'Valid userId is required.');
        }
        const cleanUserId = userId.trim();

        const userRow = db
          .prepare('SELECT id FROM Users WHERE id = ?')
          .get(cleanUserId) as { id: string } | undefined;
        if (!userRow) {
          throw new HttpError(404, 'User not found.');
        }

        const validation = validateHydrationLogInput(amountMl, drinkType);
        if (!validation.valid) {
          throw new HttpError(400, validation.error ?? 'Invalid hydration input.');
        }

        const cleanLabel =
          typeof label === 'string' && label.trim()
            ? label.trim().slice(0, 60)
            : validation.drinkType === 'coffee'
              ? 'Brewed Coffee'
              : validation.drinkType === 'energy-drink'
                ? 'Energy Drink'
                : 'Water Log';

        const logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const nowIso = new Date().toISOString();

        const membership = db
          .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ? LIMIT 1')
          .get(cleanUserId) as { team_id: string } | undefined;

        const previousRanks = membership ? getAllTeamsRanked(db) : [];
        const previousRank = membership
          ? previousRanks.find((t) => t.id === membership.team_id)?.rank ?? null
          : null;

        const tx = db.transaction(() => {
          db.prepare(
            `
            INSERT INTO HydrationLogs (id, user_id, amount_ml, drink_type, label, logged_at)
            VALUES (?, ?, ?, ?, ?, ?)
            `,
          ).run(logId, cleanUserId, validation.amountMl, validation.drinkType, cleanLabel, nowIso);

          if (membership) {
            recalculateAndStoreDailyTeamScore(db, membership.team_id);
          }
        });

        tx();

        const dashboardPayload = getDashboardPayload(db, cleanUserId);
        const updatedTeams = dashboardPayload?.teams ?? getAllTeamsRanked(db);
        const currentTeam = dashboardPayload?.activeTeam ?? null;

        let overtakeMessage: string | null = null;
        if (previousRank && currentTeam && currentTeam.rank < previousRank) {
          const passed = previousRanks.find((t) => t.rank === currentTeam.rank);
          overtakeMessage = passed
            ? `${currentTeam.name} just overtook ${passed.name} to claim Rank #${currentTeam.rank}!`
            : `${currentTeam.name} climbed to Rank #${currentTeam.rank}!`;
        }

        res.status(201).json({
          logId,
          ...(dashboardPayload ?? {}),
          team: currentTeam,
          overtakeMessage,
        });
      } catch (err) {
        next(err);
      }
    },

    deleteHydrationLog: (req: Request, res: Response, next: NextFunction) => {
      try {
        const logId = String(req.params.logId || '').trim();
        const existing = db
          .prepare('SELECT id, user_id FROM HydrationLogs WHERE id = ?')
          .get(logId) as { id: string; user_id: string } | undefined;

        if (!existing) {
          throw new HttpError(404, 'Hydration log not found.');
        }

        const membership = db
          .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ? LIMIT 1')
          .get(existing.user_id) as { team_id: string } | undefined;

        db.prepare('DELETE FROM HydrationLogs WHERE id = ?').run(logId);

        if (membership) {
          recalculateAndStoreDailyTeamScore(db, membership.team_id);
        }

        const dashboardPayload = getDashboardPayload(db, existing.user_id);
        res.json({
          deletedId: logId,
          ...(dashboardPayload ?? {}),
        });
      } catch (err) {
        next(err);
      }
    },

    getUserHistory: (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = String(req.params.userId || '').trim();
        const user = db
          .prepare('SELECT id, daily_goal, streak_days, longest_streak_days FROM Users WHERE id = ?')
          .get(userId) as
          | { id: string; daily_goal: number; streak_days: number; longest_streak_days: number }
          | undefined;

        if (!user) {
          throw new HttpError(404, 'User not found.');
        }

        const history = getUserSevenDayHistory(db, userId, user.daily_goal);
        res.json({
          ...history,
          streakDays: user.streak_days,
          longestStreakDays: user.longest_streak_days,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
