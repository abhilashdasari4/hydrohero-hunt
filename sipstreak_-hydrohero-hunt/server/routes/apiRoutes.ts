import { Router } from 'express';
import type Database from 'better-sqlite3';
import { createDashboardController } from '../controllers/dashboardController';
import { createHydrationController } from '../controllers/hydrationController';
import { createLeaderboardController } from '../controllers/leaderboardController';
import { createMigrationController } from '../controllers/migrationController';
import { createTeamsController } from '../controllers/teamsController';
import { createUsersController } from '../controllers/usersController';
import { writeRateLimiter } from '../middleware/rateLimiter';

export function createApiRouter(db: Database.Database): Router {
  const router = Router();

  const usersCtrl = createUsersController(db);
  const teamsCtrl = createTeamsController(db);
  const hydrationCtrl = createHydrationController(db);
  const leaderboardCtrl = createLeaderboardController(db);
  const dashboardCtrl = createDashboardController(db);
  const migrationCtrl = createMigrationController(db);

  // Health check
  router.get('/health', (_req, res) => {
    res.json({ ok: true, database: 'sqlite' });
  });

  // Users endpoints
  router.get('/users', usersCtrl.listUsers);
  router.get('/users/:id', usersCtrl.getUserById);
  router.post('/users', writeRateLimiter, usersCtrl.createUser);
  router.put('/users/:id', writeRateLimiter, usersCtrl.updateUser);

  // Teams endpoints
  router.get('/teams', teamsCtrl.listTeams);
  router.get('/teams/:id', teamsCtrl.getTeamById);
  router.post('/teams', writeRateLimiter, teamsCtrl.createTeam);
  router.post('/teams/join/:inviteCode', writeRateLimiter, teamsCtrl.joinByInviteCode);

  // Hydration endpoints
  router.get('/hydration/:userId', hydrationCtrl.getUserHydration);
  router.post('/hydration', writeRateLimiter, hydrationCtrl.logHydration);
  router.delete('/hydration/:logId', writeRateLimiter, hydrationCtrl.deleteHydrationLog);
  router.get('/hydration/:userId/history', hydrationCtrl.getUserHistory);

  // Leaderboard endpoint (supports ?page=1&limit=10)
  router.get('/leaderboard', leaderboardCtrl.getLeaderboard);

  // Aggregated dashboard endpoint
  router.get('/dashboard/:userId', dashboardCtrl.getDashboard);

  // Safe one-time LocalStorage migration endpoint
  router.post('/migrate-local', writeRateLimiter, migrationCtrl.migrateLocalState);

  // Unknown API route handler
  router.use((_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return router;
}
