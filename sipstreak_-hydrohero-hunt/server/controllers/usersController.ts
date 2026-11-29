import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { calculateDailyGoal } from '../services/hydrationService';
import { getDashboardPayload, getUserTodaySummary } from '../services/queryService';
import { canJoinTeam, recalculateAndStoreDailyTeamScore } from '../services/teamScoreService';
import { HttpError } from '../middleware/errorHandler';

export function createUsersController(db: Database.Database) {
  return {
    listUsers: (_req: Request, res: Response, next: NextFunction) => {
      try {
        const rows = db
          .prepare(
            `
            SELECT u.id, u.name, u.email, u.age, u.weight, u.daily_goal, u.activity_level, u.gender,
                   u.streak_days, u.longest_streak_days, u.created_at, tm.team_id
            FROM Users u
            LEFT JOIN TeamMembers tm ON tm.user_id = u.id
            ORDER BY u.created_at ASC
            `,
          )
          .all() as Array<Record<string, unknown>>;

        res.json({
          users: rows.map((r) => ({
            id: r.id,
            name: r.name,
            email: r.email,
            age: r.age,
            weightKg: r.weight,
            baseGoalMl: r.daily_goal,
            activityLevel: r.activity_level,
            gender: r.gender,
            streakDays: r.streak_days,
            longestStreakDays: r.longest_streak_days,
            teamId: r.team_id ?? null,
            createdAt: r.created_at,
          })),
        });
      } catch (err) {
        next(err);
      }
    },

    getUserById: (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = String(req.params.id || '').trim();
        const summary = getUserTodaySummary(db, userId);
        if (!summary) {
          throw new HttpError(404, 'User not found.');
        }
        res.json(summary);
      } catch (err) {
        next(err);
      }
    },

    createUser: (req: Request, res: Response, next: NextFunction) => {
      try {
        const { name, email, age, weight, activityLevel, gender, teamId, squadName } =
          req.body ?? {};

        if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
          throw new HttpError(400, 'Full name must be between 2 and 80 characters.');
        }
        if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
          throw new HttpError(400, 'A valid email address is required.');
        }

        const parsedAge = Number(age);
        if (!Number.isFinite(parsedAge) || parsedAge < 10 || parsedAge > 110) {
          throw new HttpError(400, 'Age must be between 10 and 110.');
        }

        const parsedWeight = Number(weight);
        let dailyGoal: number;
        try {
          dailyGoal = calculateDailyGoal(parsedWeight);
        } catch (err) {
          throw new HttpError(400, (err as Error).message);
        }

        const normalizedEmail = email.trim().toLowerCase();
        const existingByEmail = db
          .prepare('SELECT id FROM Users WHERE lower(email) = ?')
          .get(normalizedEmail) as { id: string } | undefined;

        if (existingByEmail) {
          // Return existing profile cleanly if email already exists
          const existingPayload = getDashboardPayload(db, existingByEmail.id);
          res.status(200).json(existingPayload);
          return;
        }

        const newUserId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const nowIso = new Date().toISOString();

        const tx = db.transaction(() => {
          db.prepare(
            `
            INSERT INTO Users (id, name, email, age, weight, daily_goal, activity_level, gender, streak_days, longest_streak_days, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
            `,
          ).run(
            newUserId,
            name.trim(),
            normalizedEmail,
            Math.round(parsedAge),
            Math.round(parsedWeight),
            dailyGoal,
            typeof activityLevel === 'string' ? activityLevel : 'moderate',
            typeof gender === 'string' ? gender : 'prefer-not-to-say',
            nowIso,
          );

          let assignedTeamId: string | null = null;

          if (typeof squadName === 'string' && squadName.trim().length >= 3) {
            const cleanName = squadName.trim().slice(0, 60);
            const newTeamId = `team-${Date.now()}`;
            const code = `${cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TEAM'}${Math.floor(10 + Math.random() * 89)}`;
            db.prepare(
              `
              INSERT INTO Teams (id, team_name, invite_code, description, max_members, created_at)
              VALUES (?, ?, ?, ?, 6, ?)
              `,
            ).run(newTeamId, cleanName, code, 'Squad launched during onboarding.', nowIso);
            assignedTeamId = newTeamId;
          } else if (typeof teamId === 'string' && teamId.trim()) {
            const teamRow = db
              .prepare('SELECT id, max_members FROM Teams WHERE id = ?')
              .get(teamId.trim()) as { id: string; max_members: number } | undefined;
            if (!teamRow) {
              throw new HttpError(404, 'Selected team does not exist.');
            }
            const countRow = db
              .prepare('SELECT COUNT(*) AS cnt FROM TeamMembers WHERE team_id = ?')
              .get(teamRow.id) as { cnt: number };
            const capCheck = canJoinTeam(countRow.cnt, teamRow.max_members);
            if (!capCheck.allowed) {
              throw new HttpError(400, capCheck.error ?? 'Team is full.');
            }
            assignedTeamId = teamRow.id;
          } else {
            // Default to Hostel Block B if space allows, otherwise first available squad
            const availableTeam = db
              .prepare(
                `
                SELECT t.id
                FROM Teams t
                LEFT JOIN TeamMembers tm ON tm.team_id = t.id
                GROUP BY t.id
                HAVING COUNT(tm.id) < t.max_members
                ORDER BY CASE WHEN t.id = 'team-block-b' THEN 0 ELSE 1 END, t.created_at ASC
                LIMIT 1
                `,
              )
              .get() as { id: string } | undefined;
            assignedTeamId = availableTeam?.id ?? null;
          }

          if (assignedTeamId) {
            db.prepare(
              `
              INSERT INTO TeamMembers (id, user_id, team_id, role, joined_at)
              VALUES (?, ?, ?, 'Member', ?)
              `,
            ).run(`tm-${newUserId}`, newUserId, assignedTeamId, nowIso);
            recalculateAndStoreDailyTeamScore(db, assignedTeamId);
          }
        });

        tx();

        const createdPayload = getDashboardPayload(db, newUserId);
        res.status(201).json(createdPayload);
      } catch (err) {
        next(err);
      }
    },

    updateUser: (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = String(req.params.id || '').trim();
        const existing = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as
          | { id: string; name: string; age: number; weight: number; activity_level: string }
          | undefined;

        if (!existing) {
          throw new HttpError(404, 'User not found.');
        }

        const { name, weight, age, activityLevel } = req.body ?? {};

        const nextName =
          typeof name === 'string' && name.trim().length >= 2
            ? name.trim().slice(0, 80)
            : existing.name;
        const nextAge =
          age !== undefined ? Number(age) : existing.age;
        if (!Number.isFinite(nextAge) || nextAge < 10 || nextAge > 110) {
          throw new HttpError(400, 'Age must be between 10 and 110.');
        }

        const nextWeight = weight !== undefined ? Number(weight) : existing.weight;
        let nextDailyGoal: number;
        try {
          nextDailyGoal = calculateDailyGoal(nextWeight);
        } catch (err) {
          throw new HttpError(400, (err as Error).message);
        }

        const nextActivity =
          typeof activityLevel === 'string' && activityLevel.trim()
            ? activityLevel.trim()
            : existing.activity_level;

        db.prepare(
          `
          UPDATE Users
          SET name = ?, age = ?, weight = ?, daily_goal = ?, activity_level = ?
          WHERE id = ?
          `,
        ).run(nextName, Math.round(nextAge), Math.round(nextWeight), nextDailyGoal, nextActivity, userId);

        const membership = db
          .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ?')
          .get(userId) as { team_id: string } | undefined;
        if (membership) {
          recalculateAndStoreDailyTeamScore(db, membership.team_id);
        }

        const updated = getDashboardPayload(db, userId);
        res.json(updated);
      } catch (err) {
        next(err);
      }
    },
  };
}
