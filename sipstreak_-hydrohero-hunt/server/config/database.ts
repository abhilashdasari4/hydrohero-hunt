import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export interface DatabaseOptions {
  dbPath?: string;
}

/**
 * Opens a SQLite database connection, enables foreign key enforcement,
 * creates all required tables and indexes, and seeds demo data when empty.
 */
export function initializeDatabase(options: DatabaseOptions = {}): Database.Database {
  const targetPath =
    options.dbPath ?? path.resolve(process.cwd(), 'data', 'sipstreak.db');

  if (targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(targetPath);

  // Enforce foreign key constraints and use WAL mode for reliable concurrent reads
  db.pragma('foreign_keys = ON');
  if (targetPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }

  createSchema(db);
  seedDemoDataIfEmpty(db);

  return db;
}

function createSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      age INTEGER NOT NULL CHECK (age >= 10 AND age <= 110),
      weight REAL NOT NULL CHECK (weight >= 30 AND weight <= 250),
      daily_goal INTEGER NOT NULL CHECK (daily_goal > 0),
      activity_level TEXT NOT NULL DEFAULT 'moderate',
      gender TEXT DEFAULT 'prefer-not-to-say',
      streak_days INTEGER NOT NULL DEFAULT 1,
      longest_streak_days INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Teams (
      id TEXT PRIMARY KEY,
      team_name TEXT NOT NULL UNIQUE,
      invite_code TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      max_members INTEGER NOT NULL DEFAULT 6 CHECK (max_members >= 4 AND max_members <= 8),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS TeamMembers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Member',
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, team_id),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES Teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS HydrationLogs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount_ml INTEGER NOT NULL CHECK (amount_ml > 0 AND amount_ml <= 5000),
      drink_type TEXT NOT NULL DEFAULT 'water',
      label TEXT NOT NULL DEFAULT 'Water',
      logged_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS DailyTeamScores (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      score REAL NOT NULL CHECK (score >= 0 AND score <= 100),
      score_date TEXT NOT NULL,
      UNIQUE (team_id, score_date),
      FOREIGN KEY (team_id) REFERENCES Teams(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_team_members_team ON TeamMembers(team_id);
    CREATE INDEX IF NOT EXISTS idx_team_members_user ON TeamMembers(user_id);
    CREATE INDEX IF NOT EXISTS idx_hydration_user_date ON HydrationLogs(user_id, logged_at);
    CREATE INDEX IF NOT EXISTS idx_daily_scores_date ON DailyTeamScores(score_date, score DESC);
  `);
}

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function getPastDateTimestamp(daysAgo: number, hourUtc = 12): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hourUtc, 15, 0, 0);
  return d.toISOString();
}

/**
 * Seeds 4 demo teams and 16 members (4 per team), plus realistic today logs
 * and 7-day history for the primary demo user in Hostel Block B.
 */
function seedDemoDataIfEmpty(db: Database.Database): void {
  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM Users').get() as { cnt: number };
  if (existingUsers.cnt > 0) {
    return;
  }

  const todayStr = getTodayDateString();

  const insertUser = db.prepare(`
    INSERT INTO Users (id, name, email, age, weight, daily_goal, activity_level, gender, streak_days, longest_streak_days, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertTeam = db.prepare(`
    INSERT INTO Teams (id, team_name, invite_code, description, max_members, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertMember = db.prepare(`
    INSERT INTO TeamMembers (id, user_id, team_id, role, joined_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertLog = db.prepare(`
    INSERT INTO HydrationLogs (id, user_id, amount_ml, drink_type, label, logged_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertDailyScore = db.prepare(`
    INSERT OR REPLACE INTO DailyTeamScores (id, team_id, score, score_date)
    VALUES (?, ?, ?, ?)
  `);

  const teams = [
    {
      id: 'team-knights',
      name: 'Aqua Knights',
      inviteCode: 'AQUA26',
      description: 'Engineering Block 3 morning hydration sprint squad.',
      maxMembers: 6,
    },
    {
      id: 'team-block-a',
      name: 'Hostel Block A',
      inviteCode: 'BLKA04',
      description: 'North Residence dorm hydration league.',
      maxMembers: 6,
    },
    {
      id: 'team-block-b',
      name: 'Hostel Block B',
      inviteCode: 'BLKB08',
      description: 'South Courtyard study & hostel demo squad.',
      maxMembers: 8,
    },
    {
      id: 'team-homies',
      name: 'Hydration Homies',
      inviteCode: 'HOMIE7',
      description: 'Design studio & CS lab evening crew.',
      maxMembers: 6,
    },
  ];

  const membersSeed = [
    // Team 1: Aqua Knights (4 members)
    { id: 'u-mira', name: 'Mira Nair', email: 'mira.nair@campus.edu', age: 21, weight: 60, activity: 'active', gender: 'female', streak: 9, longest: 14, teamId: 'team-knights', role: 'Captain', todayMl: 2100 },
    { id: 'u-rohan', name: 'Rohan Das', email: 'rohan.das@campus.edu', age: 22, weight: 70, activity: 'active', gender: 'male', streak: 6, longest: 10, teamId: 'team-knights', role: 'Member', todayMl: 1950 },
    { id: 'u-elena', name: 'Elena Kim', email: 'elena.kim@campus.edu', age: 20, weight: 62, activity: 'moderate', gender: 'female', streak: 4, longest: 7, teamId: 'team-knights', role: 'Member', todayMl: 1750 },
    { id: 'u-kabir', name: 'Kabir Shah', email: 'kabir.shah@campus.edu', age: 21, weight: 72, activity: 'active', gender: 'male', streak: 3, longest: 6, teamId: 'team-knights', role: 'Member', todayMl: 1500 },

    // Team 2: Hostel Block A (4 members)
    { id: 'u-dev', name: 'Dev Patel', email: 'dev.patel@campus.edu', age: 21, weight: 70, activity: 'moderate', gender: 'male', streak: 7, longest: 9, teamId: 'team-block-a', role: 'Captain', todayMl: 2100 },
    { id: 'u-ananya', name: 'Ananya Rao', email: 'ananya.rao@campus.edu', age: 19, weight: 60, activity: 'active', gender: 'female', streak: 5, longest: 8, teamId: 'team-block-a', role: 'Member', todayMl: 1700 },
    { id: 'u-leo', name: 'Leo Chen', email: 'leo.chen@campus.edu', age: 22, weight: 74, activity: 'moderate', gender: 'male', streak: 4, longest: 6, teamId: 'team-block-a', role: 'Member', todayMl: 1500 },
    { id: 'u-samira', name: 'Samira Ali', email: 'samira.ali@campus.edu', age: 20, weight: 62, activity: 'moderate', gender: 'female', streak: 3, longest: 5, teamId: 'team-block-a', role: 'Member', todayMl: 1150 },

    // Team 3: Hostel Block B (Primary Demo Team - 4 members)
    { id: 'user-aarav', name: 'Aarav Mehta', email: 'aarav.mehta@campus.edu', age: 21, weight: 70, activity: 'active', gender: 'male', streak: 5, longest: 11, teamId: 'team-block-b', role: 'You', todayMl: 1000 },
    { id: 'u-vikram', name: 'Vikram Gill', email: 'vikram.gill@campus.edu', age: 22, weight: 70, activity: 'active', gender: 'male', streak: 6, longest: 9, teamId: 'team-block-b', role: 'Captain', todayMl: 2200 },
    { id: 'u-chloe', name: 'Chloe Zhang', email: 'chloe.zhang@campus.edu', age: 20, weight: 60, activity: 'moderate', gender: 'female', streak: 5, longest: 7, teamId: 'team-block-b', role: 'Member', todayMl: 1850 },
    { id: 'u-omar', name: 'Omar Farooq', email: 'omar.farooq@campus.edu', age: 21, weight: 70, activity: 'moderate', gender: 'male', streak: 2, longest: 4, teamId: 'team-block-b', role: 'Member', todayMl: 1050 },

    // Team 4: Hydration Homies (4 members)
    { id: 'u-priya', name: 'Priya Verma', email: 'priya.verma@campus.edu', age: 20, weight: 60, activity: 'active', gender: 'female', streak: 8, longest: 12, teamId: 'team-homies', role: 'Captain', todayMl: 2100 },
    { id: 'u-noah', name: 'Noah Brooks', email: 'noah.brooks@campus.edu', age: 21, weight: 70, activity: 'moderate', gender: 'male', streak: 5, longest: 7, teamId: 'team-homies', role: 'Member', todayMl: 1500 },
    { id: 'u-zoya', name: 'Zoya Khan', email: 'zoya.khan@campus.edu', age: 20, weight: 60, activity: 'moderate', gender: 'female', streak: 4, longest: 6, teamId: 'team-homies', role: 'Member', todayMl: 1100 },
    { id: 'u-ethan', name: 'Ethan Cole', email: 'ethan.cole@campus.edu', age: 22, weight: 72, activity: 'sedentary', gender: 'male', streak: 2, longest: 4, teamId: 'team-homies', role: 'Member', todayMl: 900 },
  ];

  const seedTransaction = db.transaction(() => {
    const nowIso = new Date().toISOString();

    for (const t of teams) {
      insertTeam.run(t.id, t.name, t.inviteCode, t.description, t.maxMembers, nowIso);
    }

    for (const m of membersSeed) {
      const dailyGoal = Math.round(m.weight * 35);
      insertUser.run(
        m.id,
        m.name,
        m.email,
        m.age,
        m.weight,
        dailyGoal,
        m.activity,
        m.gender,
        m.streak,
        m.longest,
        nowIso,
      );
      insertMember.run(`tm-${m.id}`, m.id, m.teamId, m.role, nowIso);

      if (m.id === 'user-aarav') {
        // Give Aarav 3 distinct today logs totaling 1000ml
        insertLog.run('log-aarav-1', m.id, 250, 'cup', 'Morning Glass', `${todayStr}T08:15:00.000Z`);
        insertLog.run('log-aarav-2', m.id, 500, 'bottle', 'Lecture Bottle', `${todayStr}T11:30:00.000Z`);
        insertLog.run('log-aarav-3', m.id, 250, 'cup', 'Afternoon Refill', `${todayStr}T14:45:00.000Z`);

        // Seed 6 prior days of hydration history for Aarav
        const pastTotals = [2150, 2550, 2480, 2700, 2500, 2620];
        pastTotals.forEach((total, index) => {
          const daysAgo = 6 - index;
          insertLog.run(
            `log-aarav-hist-${daysAgo}`,
            m.id,
            total,
            'bottle',
            'Daily Hydration Total',
            getPastDateTimestamp(daysAgo, 14),
          );
        });
      } else {
        insertLog.run(`log-${m.id}-today`, m.id, m.todayMl, 'bottle', 'Daily Bottle Log', `${todayStr}T10:30:00.000Z`);
        // Seed yesterday baseline for squad history comparison
        insertLog.run(
          `log-${m.id}-prev`,
          m.id,
          Math.max(1200, m.todayMl + 200),
          'bottle',
          'Previous Day Total',
          getPastDateTimestamp(1, 15),
        );
      }
    }

    // Compute and store initial DailyTeamScores for each team
    for (const t of teams) {
      const teamMembers = membersSeed.filter((m) => m.teamId === t.id);
      const sumContribution = teamMembers.reduce((sum, m) => {
        const goal = Math.round(m.weight * 35);
        return sum + Math.min(m.todayMl / goal, 1);
      }, 0);
      const teamScore = Number(((sumContribution / teamMembers.length) * 100).toFixed(1));
      insertDailyScore.run(`dts-${t.id}-${todayStr}`, t.id, teamScore, todayStr);
    }
  });

  seedTransaction();
}
