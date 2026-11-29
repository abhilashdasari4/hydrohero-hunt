import type Database from 'better-sqlite3';
import {
  calculateCaffeineOffset,
  calculateEffectiveDailyGoal,
  calculateHydrationPercentage,
  calculateRemainingWater,
  isCaffeineDrinkType,
} from './hydrationService';
import {
  assignConsistentRanks,
  calculateMemberContribution,
  calculateSquadBalanceInsight,
  calculateTeamScore,
  type SquadBalanceInsight,
} from './teamScoreService';

export interface UserRow {
  id: string;
  name: string;
  email: string;
  age: number;
  weight: number;
  daily_goal: number;
  activity_level: string;
  gender: string;
  streak_days: number;
  longest_streak_days: number;
  created_at: string;
}

export interface HydrationLogRow {
  id: string;
  user_id: string;
  amount_ml: number;
  drink_type: string;
  label: string;
  logged_at: string;
}

export interface TeamWithDetails {
  id: string;
  name: string;
  inviteCode: string;
  description: string;
  maxMembers: number;
  createdAt: string;
  teamScore: number;
  totalIntakeMl: number;
  totalGoalMl: number;
  activeMembersCount: number;
  rank: number;
  members: Array<{
    id: string;
    name: string;
    role: string;
    avatarInitials: string;
    avatarColor: string;
    intakeMl: number;
    goalMl: number;
    completionPercent: number;
    streakDays: number;
  }>;
  balanceInsight: SquadBalanceInsight;
}

const AVATAR_PALETTE = ['#0284c7', '#06b6d4', '#2563eb', '#0891b2', '#1d4ed8', '#0ea5e9'];

function makeInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'HH'
  );
}

export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getUserTodaySummary(
  db: Database.Database,
  userId: string,
  todayStr = getTodayDateString(),
) {
  const user = db.prepare('SELECT * FROM Users WHERE id = ?').get(userId) as UserRow | undefined;
  if (!user) return null;

  const logs = db
    .prepare(
      `
      SELECT id, user_id, amount_ml, drink_type, label, logged_at
      FROM HydrationLogs
      WHERE user_id = ? AND substr(logged_at, 1, 10) = ?
      ORDER BY logged_at DESC
      `,
    )
    .all(userId, todayStr) as HydrationLogRow[];

  const waterLogs = logs.filter((l) => !isCaffeineDrinkType(l.drink_type));
  const caffeineLogs = logs.filter((l) => isCaffeineDrinkType(l.drink_type));

  const intakeMl = waterLogs.reduce((sum, l) => sum + l.amount_ml, 0);
  const caffeineOffsetMl = calculateCaffeineOffset(caffeineLogs.length);
  const effectiveGoalMl = calculateEffectiveDailyGoal(user.daily_goal, caffeineLogs.length);
  const remainingWaterMl = calculateRemainingWater(effectiveGoalMl, intakeMl);
  const hydrationPercentage = calculateHydrationPercentage(intakeMl, effectiveGoalMl);

  const membership = db
    .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ? LIMIT 1')
    .get(userId) as { team_id: string } | undefined;

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      age: user.age,
      weightKg: user.weight,
      baseGoalMl: user.daily_goal,
      activityLevel: user.activity_level,
      gender: user.gender,
      streakDays: user.streak_days,
      longestStreakDays: user.longest_streak_days,
      teamId: membership?.team_id ?? null,
      createdAt: user.created_at,
    },
    waterLogs: waterLogs.map((l) => ({
      id: l.id,
      amountMl: l.amount_ml,
      label: l.label,
      timestamp: l.logged_at,
      source: l.drink_type,
    })),
    caffeineLogs: caffeineLogs.map((l) => ({
      id: l.id,
      drinkType: l.drink_type as 'coffee' | 'energy-drink',
      label: l.label,
      offsetMl: l.amount_ml,
      timestamp: l.logged_at,
    })),
    metrics: {
      intakeMl,
      baseGoalMl: user.daily_goal,
      caffeineOffsetMl,
      effectiveGoalMl,
      remainingWaterMl,
      hydrationPercentage,
    },
  };
}

export function getAllTeamsRanked(
  db: Database.Database,
  todayStr = getTodayDateString(),
): TeamWithDetails[] {
  const teams = db
    .prepare('SELECT id, team_name, invite_code, description, max_members, created_at FROM Teams')
    .all() as Array<{
    id: string;
    team_name: string;
    invite_code: string;
    description: string;
    max_members: number;
    created_at: string;
  }>;

  const memberStmt = db.prepare(`
    SELECT
      u.id,
      u.name,
      u.daily_goal,
      u.streak_days,
      tm.role,
      COALESCE((
        SELECT SUM(h.amount_ml)
        FROM HydrationLogs h
        WHERE h.user_id = u.id
          AND substr(h.logged_at, 1, 10) = ?
          AND h.drink_type NOT IN ('coffee', 'energy-drink')
      ), 0) AS water_intake_ml,
      COALESCE((
        SELECT COUNT(*)
        FROM HydrationLogs h
        WHERE h.user_id = u.id
          AND substr(h.logged_at, 1, 10) = ?
          AND h.drink_type IN ('coffee', 'energy-drink')
      ), 0) AS caffeine_count
    FROM TeamMembers tm
    JOIN Users u ON u.id = tm.user_id
    WHERE tm.team_id = ?
    ORDER BY tm.joined_at ASC
  `);

  const rawTeams = teams.map((team) => {
    const rows = memberStmt.all(todayStr, todayStr, team.id) as Array<{
      id: string;
      name: string;
      daily_goal: number;
      streak_days: number;
      role: string;
      water_intake_ml: number;
      caffeine_count: number;
    }>;

    const members = rows.map((row, index) => {
      const effectiveGoal = calculateEffectiveDailyGoal(row.daily_goal, row.caffeine_count);
      const completionPercent = Math.round(
        calculateMemberContribution(row.water_intake_ml, effectiveGoal) * 100,
      );
      return {
        id: row.id,
        name: row.name,
        role: row.role,
        avatarInitials: makeInitials(row.name),
        avatarColor: AVATAR_PALETTE[index % AVATAR_PALETTE.length],
        intakeMl: row.water_intake_ml,
        goalMl: effectiveGoal,
        completionPercent,
        streakDays: row.streak_days,
      };
    });

    const teamScore = calculateTeamScore(
      members.map((m) => ({ intakeMl: m.intakeMl, dailyGoalMl: m.goalMl })),
    );
    const totalIntakeMl = members.reduce((sum, m) => sum + m.intakeMl, 0);
    const totalGoalMl = members.reduce((sum, m) => sum + m.goalMl, 0);
    const activeMembersCount = members.filter((m) => m.intakeMl > 0).length;
    const balanceInsight = calculateSquadBalanceInsight(
      members.map((m) => ({
        id: m.id,
        name: m.name,
        intakeMl: m.intakeMl,
        dailyGoalMl: m.goalMl,
      })),
    );

    return {
      id: team.id,
      name: team.team_name,
      inviteCode: team.invite_code,
      description: team.description,
      maxMembers: team.max_members,
      createdAt: team.created_at,
      teamScore,
      totalIntakeMl,
      totalGoalMl,
      activeMembersCount,
      members,
      balanceInsight,
    };
  });

  return assignConsistentRanks(rawTeams);
}

export function getUserSevenDayHistory(
  db: Database.Database,
  userId: string,
  baseGoalMl: number,
) {
  const days: Array<{
    day: string;
    date: string;
    intakeMl: number;
    goalMl: number;
    teamAvgMl: number;
    caffeineCount: number;
  }> = [];

  const userDayStmt = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN drink_type NOT IN ('coffee', 'energy-drink') THEN amount_ml ELSE 0 END), 0) AS water_ml,
      COALESCE(SUM(CASE WHEN drink_type IN ('coffee', 'energy-drink') THEN 1 ELSE 0 END), 0) AS caffeine_cnt
    FROM HydrationLogs
    WHERE user_id = ? AND substr(logged_at, 1, 10) = ?
  `);

  const membership = db
    .prepare('SELECT team_id FROM TeamMembers WHERE user_id = ? LIMIT 1')
    .get(userId) as { team_id: string } | undefined;

  const teamAvgStmt = db.prepare(`
    SELECT COALESCE(AVG(member_total), 0) AS avg_ml
    FROM (
      SELECT
        tm.user_id,
        COALESCE(SUM(CASE WHEN h.drink_type NOT IN ('coffee', 'energy-drink') THEN h.amount_ml ELSE 0 END), 0) AS member_total
      FROM TeamMembers tm
      LEFT JOIN HydrationLogs h
        ON h.user_id = tm.user_id AND substr(h.logged_at, 1, 10) = ?
      WHERE tm.team_id = ?
      GROUP BY tm.user_id
    )
  `);

  const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - offset);
    const dateStr = d.toISOString().slice(0, 10);
    const dayLabel = offset === 0 ? 'Today' : weekdayNames[d.getUTCDay()];

    const userRow = userDayStmt.get(userId, dateStr) as { water_ml: number; caffeine_cnt: number };
    const teamRow = membership
      ? (teamAvgStmt.get(dateStr, membership.team_id) as { avg_ml: number })
      : { avg_ml: userRow.water_ml };

    days.push({
      day: dayLabel,
      date: dateStr,
      intakeMl: Math.round(userRow.water_ml),
      goalMl: baseGoalMl + userRow.caffeine_cnt * 200,
      teamAvgMl: Math.round(teamRow.avg_ml || 1800),
      caffeineCount: userRow.caffeine_cnt,
    });
  }

  const totalIntake = days.reduce((s, d) => s + d.intakeMl, 0);
  const weeklyAverageMl = Math.round(totalIntake / days.length);
  const bestDay = days.reduce((best, cur) => (cur.intakeMl > best.intakeMl ? cur : best), days[0]);
  const daysHitGoal = days.filter((d) => d.intakeMl >= d.goalMl).length;

  return {
    series: days,
    weeklyAverageMl,
    bestDay,
    daysHitGoal,
  };
}

export function getDashboardPayload(db: Database.Database, userId: string) {
  const summary = getUserTodaySummary(db, userId);
  if (!summary) return null;

  const rankedTeams = getAllTeamsRanked(db);
  const activeTeam = summary.user.teamId
    ? rankedTeams.find((t) => t.id === summary.user.teamId) ?? rankedTeams[0] ?? null
    : rankedTeams[0] ?? null;

  const history = getUserSevenDayHistory(db, userId, summary.user.baseGoalMl);

  return {
    ...summary,
    activeTeam,
    teams: rankedTeams,
    history,
  };
}

