import type Database from 'better-sqlite3';

export const MIN_TEAM_SIZE = 4;
export const MAX_TEAM_SIZE = 8;

export interface MemberProgressInput {
  id: string;
  name: string;
  intakeMl: number;
  dailyGoalMl: number;
}

export interface SquadBalanceInsight {
  averageCompletionPercent: number;
  goalAchievedCount: number;
  belowHalfCount: number;
  lowestCompletionPercent: number;
  lowestMemberName: string | null;
  participationStatus: string;
  insightMessage: string;
}

/**
 * MemberContribution = MIN(Intake / DailyGoal, 1)
 * Caps each member at 100% so one high-volume drinker cannot carry inactive teammates.
 */
export function calculateMemberContribution(intakeMl: number, dailyGoalMl: number): number {
  if (!Number.isFinite(dailyGoalMl) || dailyGoalMl <= 0) {
    return 0;
  }
  const safeIntake = Number.isFinite(intakeMl) && intakeMl > 0 ? intakeMl : 0;
  return Math.min(safeIntake / dailyGoalMl, 1);
}

/**
 * TeamScore = (SUM(MemberContribution) / TeamSize) * 100
 */
export function calculateTeamScore(
  members: Array<{ intakeMl: number; dailyGoalMl: number }>,
): number {
  if (!Array.isArray(members) || members.length === 0) {
    return 0;
  }
  const sumContribution = members.reduce(
    (sum, member) => sum + calculateMemberContribution(member.intakeMl, member.dailyGoalMl),
    0,
  );
  return Number(((sumContribution / members.length) * 100).toFixed(1));
}

export function validateTeamSizeBounds(size: number): {
  valid: boolean;
  error?: string;
} {
  if (!Number.isInteger(size) || size < MIN_TEAM_SIZE || size > MAX_TEAM_SIZE) {
    return {
      valid: false,
      error: `Team size must be between ${MIN_TEAM_SIZE} and ${MAX_TEAM_SIZE} members.`,
    };
  }
  return { valid: true };
}

export function canJoinTeam(currentMemberCount: number, maxMembers: number): {
  allowed: boolean;
  error?: string;
} {
  const effectiveCap = Math.min(MAX_TEAM_SIZE, Math.max(MIN_TEAM_SIZE, maxMembers));
  if (currentMemberCount >= effectiveCap) {
    return {
      allowed: false,
      error: `This squad is already full (${currentMemberCount}/${effectiveCap} members).`,
    };
  }
  return { allowed: true };
}

/**
 * HYDROHERO SQUAD BALANCE INSIGHT
 * Analyzes how evenly hydration progress is distributed across squad members
 * using understandable, non-medical calculations.
 */
export function calculateSquadBalanceInsight(
  members: MemberProgressInput[],
): SquadBalanceInsight {
  if (!Array.isArray(members) || members.length === 0) {
    return {
      averageCompletionPercent: 0,
      goalAchievedCount: 0,
      belowHalfCount: 0,
      lowestCompletionPercent: 0,
      lowestMemberName: null,
      participationStatus: 'No Members Yet',
      insightMessage: 'Invite 4 to 8 members to unlock squad balance insights.',
    };
  }

  let totalCompletion = 0;
  let goalAchievedCount = 0;
  let belowHalfCount = 0;
  let lowestCompletion = 100;
  let lowestMemberName: string | null = null;

  for (const member of members) {
    const contribution = calculateMemberContribution(member.intakeMl, member.dailyGoalMl);
    const pct = Math.round(contribution * 100);
    totalCompletion += pct;

    if (pct >= 100) {
      goalAchievedCount += 1;
    }
    if (pct < 50) {
      belowHalfCount += 1;
    }
    if (pct <= lowestCompletion) {
      lowestCompletion = pct;
      lowestMemberName = member.name.split(' ')[0] || member.name;
    }
  }

  const averageCompletionPercent = Number((totalCompletion / members.length).toFixed(1));

  let participationStatus = 'Steady Progress';
  let insightMessage = `Squad is averaging ${averageCompletionPercent}% completion today.`;

  if (goalAchievedCount === members.length) {
    participationStatus = 'Full Squad Victory';
    insightMessage = 'Every squad member reached 100% of their daily hydration goal today.';
  } else if (belowHalfCount === 0 && averageCompletionPercent >= 70) {
    participationStatus = 'Balanced & Thriving';
    insightMessage = `Strong balanced momentum across all ${members.length} members (${goalAchievedCount} already at 100%).`;
  } else if (belowHalfCount > 0 && averageCompletionPercent >= 50) {
    participationStatus = 'Needs Encouragement';
    insightMessage =
      belowHalfCount === 1
        ? `Your team is progressing well, but 1 member needs encouragement.`
        : `Your team is progressing well, but ${belowHalfCount} members need encouragement.`;
  } else if (belowHalfCount > 0) {
    participationStatus = 'Warm-Up Phase';
    insightMessage = `${belowHalfCount} of ${members.length} members are below 50% today. A quick water check-in can lift the squad score.`;
  }

  return {
    averageCompletionPercent,
    goalAchievedCount,
    belowHalfCount,
    lowestCompletionPercent: lowestCompletion,
    lowestMemberName,
    participationStatus,
    insightMessage,
  };
}

/**
 * Assigns consistent competition ranks for sorted teams (equal scores share the same rank: 1, 1, 3).
 */
export function assignConsistentRanks<T extends { teamScore: number; totalIntakeMl: number }>(
  teams: T[],
): Array<T & { rank: number }> {
  const sorted = [...teams].sort((a, b) => {
    if (b.teamScore !== a.teamScore) return b.teamScore - a.teamScore;
    return b.totalIntakeMl - a.totalIntakeMl;
  });

  let currentRank = 1;
  return sorted.map((team, index) => {
    if (index > 0 && team.teamScore < sorted[index - 1].teamScore) {
      currentRank = index + 1;
    }
    return {
      ...team,
      rank: currentRank,
    };
  });
}

/**
 * Reads today's member intake and goals from SQLite and updates DailyTeamScores.
 */
export function recalculateAndStoreDailyTeamScore(
  db: Database.Database,
  teamId: string,
  scoreDate = new Date().toISOString().slice(0, 10),
): number {
  const rows = db
    .prepare(
      `
      SELECT
        u.id,
        u.daily_goal AS base_goal,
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
      `,
    )
    .all(scoreDate, scoreDate, teamId) as Array<{
    id: string;
    base_goal: number;
    water_intake_ml: number;
    caffeine_count: number;
  }>;

  const score = calculateTeamScore(
    rows.map((r) => ({
      intakeMl: r.water_intake_ml,
      dailyGoalMl: r.base_goal + r.caffeine_count * 200,
    })),
  );

  db.prepare(
    `
    INSERT INTO DailyTeamScores (id, team_id, score, score_date)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(team_id, score_date) DO UPDATE SET score = excluded.score
    `,
  ).run(`dts-${teamId}-${scoreDate}`, teamId, score, scoreDate);

  return score;
}
