import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../app';
import { initializeDatabase } from '../config/database';
import {
  calculateDailyGoal,
  calculateHydrationPercentage,
  calculateRemainingWater,
  validateHydrationLogInput,
} from '../services/hydrationService';
import {
  assignConsistentRanks,
  calculateMemberContribution,
  calculateSquadBalanceInsight,
  calculateTeamScore,
  validateTeamSizeBounds,
} from '../services/teamScoreService';

async function startTestServer(dbPath: string) {
  const db = initializeDatabase({ dbPath });
  const app = createApp(db);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind test server');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    db,
    server,
    baseUrl,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    },
  };
}

// ---------- Hydration Unit Tests ----------

test('calculateDailyGoal calculates WeightKg * 35 accurately', () => {
  assert.equal(calculateDailyGoal(70), 2450);
  assert.equal(calculateDailyGoal(60), 2100);
});

test('calculateHydrationPercentage and calculateRemainingWater behave safely', () => {
  assert.equal(calculateHydrationPercentage(500, 2000), 25);
  assert.equal(calculateRemainingWater(2450, 500), 1950);
  // Remaining water cannot become negative
  assert.equal(calculateRemainingWater(2000, 3200), 0);
});

test('validateHydrationLogInput rejects invalid negative or zero water intake', () => {
  assert.equal(validateHydrationLogInput(-250, 'water').valid, false);
  assert.equal(validateHydrationLogInput(0, 'cup').valid, false);
  assert.equal(validateHydrationLogInput(500, 'bottle').valid, true);
});

// ---------- Team Score Unit Tests ----------

test('calculateTeamScore handles 100%, 50%, capped 150%, 0%, and mixed goals', () => {
  // All members at 100% -> 100%
  assert.equal(
    calculateTeamScore([
      { intakeMl: 2000, dailyGoalMl: 2000 },
      { intakeMl: 2450, dailyGoalMl: 2450 },
      { intakeMl: 2100, dailyGoalMl: 2100 },
      { intakeMl: 2500, dailyGoalMl: 2500 },
    ]),
    100,
  );

  // All members at 50% -> 50%
  assert.equal(
    calculateTeamScore([
      { intakeMl: 1000, dailyGoalMl: 2000 },
      { intakeMl: 1225, dailyGoalMl: 2450 },
      { intakeMl: 1050, dailyGoalMl: 2100 },
      { intakeMl: 1250, dailyGoalMl: 2500 },
    ]),
    50,
  );

  // Member at 150% must be capped at 100%; member at 0% contributes 0%
  assert.equal(calculateMemberContribution(3000, 2000), 1);
  assert.equal(calculateMemberContribution(0, 2000), 0);
  assert.equal(
    calculateTeamScore([
      { intakeMl: 3000, dailyGoalMl: 2000 }, // 150% -> capped 1.0
      { intakeMl: 0, dailyGoalMl: 2000 }, // 0.0
      { intakeMl: 1000, dailyGoalMl: 2000 }, // 0.5
      { intakeMl: 1000, dailyGoalMl: 2000 }, // 0.5
    ]),
    50,
  );

  // Different member goals calculated accurately: (1.0 + 0.5 + 0.8 + 0.7) / 4 * 100 = 75.0
  assert.equal(
    calculateTeamScore([
      { intakeMl: 2100, dailyGoalMl: 2100 }, // 60kg -> 100%
      { intakeMl: 1225, dailyGoalMl: 2450 }, // 70kg -> 50%
      { intakeMl: 2240, dailyGoalMl: 2800 }, // 80kg -> 80%
      { intakeMl: 1400, dailyGoalMl: 2000 }, // -> 70%
    ]),
    75,
  );
});

test('assignConsistentRanks gives equal rank to tied team scores', () => {
  const ranked = assignConsistentRanks([
    { id: 'a', teamScore: 80.0, totalIntakeMl: 7000 },
    { id: 'b', teamScore: 80.0, totalIntakeMl: 6800 },
    { id: 'c', teamScore: 65.0, totalIntakeMl: 5000 },
  ]);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].rank, 1);
  assert.equal(ranked[2].rank, 3);
});

test('validateTeamSizeBounds enforces 4 to 8 members', () => {
  assert.equal(validateTeamSizeBounds(3).valid, false);
  assert.equal(validateTeamSizeBounds(4).valid, true);
  assert.equal(validateTeamSizeBounds(8).valid, true);
  assert.equal(validateTeamSizeBounds(9).valid, false);
});

test('calculateSquadBalanceInsight reports accurate metrics and helpful message', () => {
  const insight = calculateSquadBalanceInsight([
    { id: '1', name: 'Aarav Mehta', intakeMl: 2500, dailyGoalMl: 2450 }, // 100%
    { id: '2', name: 'Vikram Gill', intakeMl: 2000, dailyGoalMl: 2450 }, // 82%
    { id: '3', name: 'Chloe Zhang', intakeMl: 800, dailyGoalMl: 2100 }, // 38%
    { id: '4', name: 'Omar Farooq', intakeMl: 600, dailyGoalMl: 2450 }, // 24%
  ]);
  assert.equal(insight.goalAchievedCount, 1);
  assert.equal(insight.belowHalfCount, 2);
  assert.equal(insight.lowestCompletionPercent, 24);
  assert.equal(insight.lowestMemberName, 'Omar');
  assert.match(insight.insightMessage, /2 members need encouragement/);
});

// ---------- API & SQLite Persistence Integration Tests ----------

test('API validation, hydration logging, leaderboard updates, and SQLite persistence', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sipstreak-test-'));
  const dbPath = path.join(tmpDir, 'test.db');

  let srv = await startTestServer(dbPath);

  try {
    // 1. Seeded demo data check: 4 teams, 16 members, Hostel Block B exists
    const teamsRes = await fetch(`${srv.baseUrl}/api/teams`);
    assert.equal(teamsRes.status, 200);
    const teamsJson = (await teamsRes.json()) as { teams: Array<{ id: string; name: string; members: unknown[] }> };
    assert.equal(teamsJson.teams.length, 4);
    const totalMembers = teamsJson.teams.reduce((sum, t) => sum + t.members.length, 0);
    assert.equal(totalMembers, 16);

    // 2. Reject invalid negative water intake
    const invalidHydration = await fetch(`${srv.baseUrl}/api/hydration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user-aarav', amountMl: -500, drinkType: 'water' }),
    });
    assert.equal(invalidHydration.status, 400);

    // 3. Reject malformed JSON cleanly
    const badJsonRes = await fetch(`${srv.baseUrl}/api/hydration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad-json',
    });
    assert.equal(badJsonRes.status, 400);

    // 4. Reject invalid team size (<4 or >8)
    const badTeamSize = await fetch(`${srv.baseUrl}/api/teams`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamName: 'Tiny Squad', maxMembers: 2, userId: 'user-aarav' }),
    });
    assert.equal(badTeamSize.status, 400);

    // 5. Reject invalid team membership join (non-existent invite code)
    const badJoin = await fetch(`${srv.baseUrl}/api/teams/join/INVALID99`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user-aarav' }),
    });
    assert.equal(badJoin.status, 404);

    // 6. Log +500ml water for user-aarav and verify intake + leaderboard update
    const beforeDash = await (await fetch(`${srv.baseUrl}/api/dashboard/user-aarav`)).json() as {
      metrics: { intakeMl: number; remainingWaterMl: number };
      activeTeam: { teamScore: number };
    };
    const logRes = await fetch(`${srv.baseUrl}/api/hydration`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user-aarav', amountMl: 500, drinkType: 'bottle', label: 'Test Bottle' }),
    });
    assert.equal(logRes.status, 201);
    const logJson = (await logRes.json()) as {
      metrics: { intakeMl: number; remainingWaterMl: number };
      team: { teamScore: number };
    };
    assert.equal(logJson.metrics.intakeMl, beforeDash.metrics.intakeMl + 500);
    assert.ok(logJson.team.teamScore > beforeDash.activeTeam.teamScore);

    // 7. Paginated leaderboard check (?page=1&limit=2)
    const lbRes = await fetch(`${srv.baseUrl}/api/leaderboard?page=1&limit=2`);
    assert.equal(lbRes.status, 200);
    const lbJson = (await lbRes.json()) as {
      page: number;
      limit: number;
      totalTeams: number;
      totalPages: number;
      teams: unknown[];
    };
    assert.equal(lbJson.page, 1);
    assert.equal(lbJson.limit, 2);
    assert.equal(lbJson.totalTeams, 4);
    assert.equal(lbJson.totalPages, 2);
    assert.equal(lbJson.teams.length, 2);

    // 8. 7-day hydration history endpoint check
    const histRes = await fetch(`${srv.baseUrl}/api/hydration/user-aarav/history`);
    assert.equal(histRes.status, 200);
    const histJson = (await histRes.json()) as { series: unknown[]; weeklyAverageMl: number };
    assert.equal(histJson.series.length, 7);
    assert.ok(histJson.weeklyAverageMl > 0);

    // 9. Update user weight via PUT /api/users/:id and verify daily_goal recalculation
    const updateRes = await fetch(`${srv.baseUrl}/api/users/user-aarav`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Aarav Mehta', weight: 80, activityLevel: 'active' }),
    });
    assert.equal(updateRes.status, 200);
    const updateJson = (await updateRes.json()) as { user: { baseGoalMl: number } };
    assert.equal(updateJson.user.baseGoalMl, 2800);

    // 10. Safe one-time LocalStorage migration idempotency
    const migPayload = {
      userId: 'user-aarav',
      waterLogs: [
        { id: 'legacy-w-1', amountMl: 300, label: 'Legacy Cup', timestamp: new Date().toISOString(), source: 'cup' },
      ],
      caffeineLogs: [],
    };
    const mig1 = await (
      await fetch(`${srv.baseUrl}/api/migrate-local`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(migPayload),
      })
    ).json() as { migrated: boolean; importedLogsCount: number };
    assert.equal(mig1.migrated, true);
    assert.equal(mig1.importedLogsCount, 1);

    const mig2 = await (
      await fetch(`${srv.baseUrl}/api/migrate-local`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(migPayload),
      })
    ).json() as { migrated: boolean; importedLogsCount: number };
    assert.equal(mig2.migrated, true);
    assert.equal(mig2.importedLogsCount, 0);

    // 11. Delete migrated log cleanly
    const delRes = await fetch(`${srv.baseUrl}/api/hydration/legacy-w-1`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    // 12. Verify SQLite persistence across server restart
    await srv.close();
    srv = await startTestServer(dbPath);
    const afterRestartDash = await (await fetch(`${srv.baseUrl}/api/dashboard/user-aarav`)).json() as {
      metrics: { intakeMl: number; baseGoalMl: number };
    };
    assert.equal(afterRestartDash.metrics.intakeMl, beforeDash.metrics.intakeMl + 500);
    assert.equal(afterRestartDash.metrics.baseGoalMl, 2800);
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

