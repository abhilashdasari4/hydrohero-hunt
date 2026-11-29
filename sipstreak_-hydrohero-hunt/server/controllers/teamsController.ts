import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import { getAllTeamsRanked } from '../services/queryService';
import {
  canJoinTeam,
  recalculateAndStoreDailyTeamScore,
  validateTeamSizeBounds,
} from '../services/teamScoreService';
import { HttpError } from '../middleware/errorHandler';

export function createTeamsController(db: Database.Database) {
  return {
    listTeams: (_req: Request, res: Response, next: NextFunction) => {
      try {
        const teams = getAllTeamsRanked(db);
        res.json({ teams });
      } catch (err) {
        next(err);
      }
    },

    getTeamById: (req: Request, res: Response, next: NextFunction) => {
      try {
        const teamId = String(req.params.id || '').trim();
        const teams = getAllTeamsRanked(db);
        const match = teams.find((t) => t.id === teamId);
        if (!match) {
          throw new HttpError(404, 'Team not found.');
        }
        res.json({ team: match });
      } catch (err) {
        next(err);
      }
    },

    createTeam: (req: Request, res: Response, next: NextFunction) => {
      try {
        const { teamName, description, maxMembers, userId } = req.body ?? {};

        if (typeof teamName !== 'string' || teamName.trim().length < 3 || teamName.trim().length > 60) {
          throw new HttpError(400, 'Team name must be between 3 and 60 characters.');
        }

        const sizeNum = maxMembers !== undefined ? Number(maxMembers) : 6;
        const sizeValidation = validateTeamSizeBounds(sizeNum);
        if (!sizeValidation.valid) {
          throw new HttpError(400, sizeValidation.error ?? 'Invalid team size.');
        }

        const creatorId = typeof userId === 'string' && userId.trim() ? userId.trim() : null;
        if (!creatorId) {
          throw new HttpError(400, 'A valid userId is required to create a team.');
        }

        const userExists = db.prepare('SELECT id FROM Users WHERE id = ?').get(creatorId);
        if (!userExists) {
          throw new HttpError(404, 'Creator user not found.');
        }

        const cleanName = teamName.trim();
        const duplicateName = db
          .prepare('SELECT id FROM Teams WHERE lower(team_name) = ?')
          .get(cleanName.toLowerCase());
        if (duplicateName) {
          throw new HttpError(409, 'A squad with that name already exists.');
        }

        const newTeamId = `team-${Date.now()}`;
        const inviteCode = `${cleanName.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'HYDRO'}${Math.floor(10 + Math.random() * 89)}`;
        const nowIso = new Date().toISOString();

        const tx = db.transaction(() => {
          const prevMembership = db
            .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ?')
            .get(creatorId) as { team_id: string } | undefined;

          db.prepare(
            `
            INSERT INTO Teams (id, team_name, invite_code, description, max_members, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            `,
          ).run(
            newTeamId,
            cleanName,
            inviteCode,
            typeof description === 'string' && description.trim()
              ? description.trim().slice(0, 160)
              : 'Collaborative SipStreak hydration squad.',
            sizeNum,
            nowIso,
          );

          db.prepare('DELETE FROM TeamMembers WHERE user_id = ?').run(creatorId);
          db.prepare(
            `
            INSERT INTO TeamMembers (id, user_id, team_id, role, joined_at)
            VALUES (?, ?, ?, 'Captain', ?)
            `,
          ).run(`tm-${creatorId}-${Date.now()}`, creatorId, newTeamId, nowIso);

          if (prevMembership) {
            recalculateAndStoreDailyTeamScore(db, prevMembership.team_id);
          }
          recalculateAndStoreDailyTeamScore(db, newTeamId);
        });

        tx();

        const createdTeam = getAllTeamsRanked(db).find((t) => t.id === newTeamId);
        res.status(201).json({
          message: `Created "${cleanName}" (Invite code: ${inviteCode})`,
          team: createdTeam,
        });
      } catch (err) {
        next(err);
      }
    },

    joinByInviteCode: (req: Request, res: Response, next: NextFunction) => {
      try {
        const inviteCode = String(req.params.inviteCode || '').trim().toUpperCase();
        const { userId } = req.body ?? {};

        if (!inviteCode) {
          throw new HttpError(400, 'Invite code is required.');
        }
        if (typeof userId !== 'string' || !userId.trim()) {
          throw new HttpError(400, 'Valid userId is required to join a team.');
        }

        const cleanUserId = userId.trim();
        const userExists = db.prepare('SELECT id FROM Users WHERE id = ?').get(cleanUserId);
        if (!userExists) {
          throw new HttpError(404, 'User not found.');
        }

        const targetTeam = db
          .prepare('SELECT id, team_name, max_members FROM Teams WHERE upper(invite_code) = ?')
          .get(inviteCode) as { id: string; team_name: string; max_members: number } | undefined;

        if (!targetTeam) {
          throw new HttpError(404, `No squad found with invite code "${inviteCode}".`);
        }

        const alreadyMember = db
          .prepare('SELECT id FROM TeamMembers WHERE user_id = ? AND team_id = ?')
          .get(cleanUserId, targetTeam.id);

        if (alreadyMember) {
          const team = getAllTeamsRanked(db).find((t) => t.id === targetTeam.id);
          res.json({ message: `You are already a member of ${targetTeam.team_name}.`, team });
          return;
        }

        const countRow = db
          .prepare('SELECT COUNT(*) AS cnt FROM TeamMembers WHERE team_id = ?')
          .get(targetTeam.id) as { cnt: number };

        const capCheck = canJoinTeam(countRow.cnt, targetTeam.max_members);
        if (!capCheck.allowed) {
          throw new HttpError(400, capCheck.error ?? 'Squad is at capacity.');
        }

        const tx = db.transaction(() => {
          const prevMembership = db
            .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ?')
            .get(cleanUserId) as { team_id: string } | undefined;

          db.prepare('DELETE FROM TeamMembers WHERE user_id = ?').run(cleanUserId);
          db.prepare(
            `
            INSERT INTO TeamMembers (id, user_id, team_id, role, joined_at)
            VALUES (?, ?, ?, 'Member', ?)
            `,
          ).run(`tm-${cleanUserId}-${Date.now()}`, cleanUserId, targetTeam.id, new Date().toISOString());

          if (prevMembership) {
            recalculateAndStoreDailyTeamScore(db, prevMembership.team_id);
          }
          recalculateAndStoreDailyTeamScore(db, targetTeam.id);
        });

        tx();

        const joinedTeam = getAllTeamsRanked(db).find((t) => t.id === targetTeam.id);
        res.json({
          message: `Joined ${targetTeam.team_name}!`,
          team: joinedTeam,
        });
      } catch (err) {
        next(err);
      }
    },
  };
}
