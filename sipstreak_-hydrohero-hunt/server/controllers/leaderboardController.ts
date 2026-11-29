import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { getAllTeamsRanked, getTodayDateString } from '../services/queryService';
import { recalculateAndStoreDailyTeamScore } from '../services/teamScoreService';

export function createLeaderboardController(db: Database.Database) {
  return {
    getLeaderboard: (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawPage = Number(req.query.page ?? 1);
        const rawLimit = Number(req.query.limit ?? 10);

        const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
        const limit =
          Number.isFinite(rawLimit) && rawLimit >= 1 && rawLimit <= 50
            ? Math.floor(rawLimit)
            : 10;

        const todayStr = getTodayDateString();
        const rankedTeams = getAllTeamsRanked(db, todayStr);

        // Keep DailyTeamScores synchronized for all teams
        for (const team of rankedTeams) {
          recalculateAndStoreDailyTeamScore(db, team.id, todayStr);
        }

        const totalTeams = rankedTeams.length;
        const totalPages = Math.max(1, Math.ceil(totalTeams / limit));
        const safePage = Math.min(page, totalPages);
        const offset = (safePage - 1) * limit;
        const items = rankedTeams.slice(offset, offset + limit);

        res.json({
          page: safePage,
          limit,
          totalTeams,
          totalPages,
          scoreDate: todayStr,
          teams: items,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
