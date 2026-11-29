# SipStreak – HydroHero Hunt

A collaborative, gamified daily hydration web application built for college students, hostel residents, and office squads. Users track personalized water intake, offset caffeinated beverages, grow a virtual plant companion, locate campus refill stations, and compete fairly in 4–8 member teams.

---

## Problem Statement & Objectives

Many students and office workers forget to drink enough water during busy schedules, while solo reminder apps often fail to maintain long-term motivation. SipStreak solves this by combining personalized science-backed hydration targets with fair team accountability:

1. **Personalized Hydration Goals**: Automatically compute daily targets from body weight (`WeightKg × 35 ml`) plus automatic `+200 ml` compensatory adjustments per caffeinated drink.
2. **Fair Collaborative Team Scoring**: Encourage teamwork in 4–8 person squads without allowing one over-hydrating member to distort the team score.
3. **Clean Three-Tier Architecture**: Separate presentation, backend business logic, and SQLite persistence so calculations, validation, and data stay consistent and reliable.
4. **Engaging Habit Loops**: Virtual 5-stage plant companion, 7-day trend analytics, QR bottle quick-logging, and campus refill station discovery.

---

## Technologies Used

- **Presentation Layer**: React 19, TypeScript, Tailwind CSS v4, Lucide React, Recharts, Leaflet, QRCode.react
- **Business Logic Layer**: Node.js, Express.js, `cors`, `express-rate-limit`
- **Data Layer**: SQLite via `better-sqlite3` (WAL mode + Foreign Keys enforced)
- **Testing & Build Tooling**: Node.js built-in test runner (`node:test`) with `tsx`, Vite 8

---

## Three-Tier Architecture Overview

```text
[ Presentation Layer (src/) ]
   React Components, Charts, Campus Map, API Client (src/services/api.ts)
          │
          │  HTTP / JSON REST Requests (/api/*)
          ▼
[ Business Logic Layer (server/) ]
   Express Routes → Controllers → Services (hydrationService, teamScoreService, queryService)
   Input Validation, Rate Limiting, CORS, Error Handling
          │
          │  Parameterized SQL Queries
          ▼
[ Data Layer (data/sipstreak.db) ]
   SQLite Database (Users, Teams, TeamMembers, HydrationLogs, DailyTeamScores)
```

- **No direct database access from the frontend**: All reads and writes go through `/api/*`.
- **Single source of truth for calculations**: Official hydration formulas and team scoring logic run exclusively inside `server/services/`.

---

## Database Schema (SQLite)

The database initializes automatically on server startup in `server/config/database.ts` with 5 relational tables:

1. **`Users`**: `id` (PK), `name`, `email` (unique), `age`, `weight`, `daily_goal`, `activity_level`, `gender`, `streak_days`, `longest_streak_days`, `created_at`
2. **`Teams`**: `id` (PK), `team_name`, `invite_code` (unique), `description`, `max_members` (`CHECK 4..8`), `created_at`
3. **`TeamMembers`**: `id` (PK), `user_id` (FK -> Users), `team_id` (FK -> Teams), `role`, `joined_at` (`UNIQUE(user_id, team_id)`)
4. **`HydrationLogs`**: `id` (PK), `user_id` (FK -> Users), `amount_ml` (`CHECK 1..5000`), `drink_type`, `label`, `logged_at`
5. **`DailyTeamScores`**: `id` (PK), `team_id` (FK -> Teams), `score_date`, `team_score`, `total_intake_ml`, `calculated_at` (`UNIQUE(team_id, score_date)`)

On first startup, SipStreak seeds **4 demo teams and 16 members** (including **Hostel Block B** for the demo account `aarav.mehta@campus.edu`).

---

## Hydration & Fair Team Scoring Algorithm

### Individual Calculations
- **Daily Base Goal**: `DailyGoal = WeightKg × 35` ml
- **Caffeine Offset**: `+200` ml added per logged coffee or energy drink
- **Effective Daily Goal**: `EffectiveGoal = DailyGoal + (CaffeineCount × 200)`
- **Remaining Water**: `RemainingWater = MAX(0, EffectiveGoal - TodayIntake)`
- **Hydration Percentage**: `ROUND((TodayIntake / EffectiveGoal) × 100)`

### Team Scoring Formula (Capped Fair Contribution)
Each member's daily contribution is capped at `1.0` (100%):
```text
MemberContribution = MIN(MemberIntake / MemberEffectiveGoal, 1)
TeamScore = (SUM(MemberContribution) / TeamSize) × 100
```
Capping at `1.0` ensures a single member drinking 200% of their goal cannot compensate for teammates who haven't hydrated yet. Tied scores receive identical ranks using consistent ranking (`1, 1, 3`).

### Innovation Feature: HydroHero Squad Balance Insight
Computes real-time team balance metrics from persisted data:
- Average member completion percentage
- Count of members at 100% goal
- Count of members below 50% goal
- Lowest individual completion percentage and first name
- Non-medical participation status and encouragement prompt

---

## REST API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/users` | List users |
| `GET` | `/api/users/:id` | Get user summary & today's metrics |
| `POST` | `/api/users` | Create user (computes `daily_goal = weight × 35`) & assign squad |
| `PUT` | `/api/users/:id` | Update profile/weight, recalculate `daily_goal` & team score |
| `GET` | `/api/teams` | List all ranked teams with members & balance insight |
| `GET` | `/api/teams/:id` | Get specific team details |
| `POST` | `/api/teams` | Create new squad (enforces size 4–8) |
| `POST` | `/api/teams/join/:inviteCode` | Join squad using invite code (enforces team capacity) |
| `GET` | `/api/hydration/:userId` | Get user's today logs & hydration metrics |
| `POST` | `/api/hydration` | Log water (`10–5000 ml`) or caffeine (`coffee` / `energy-drink`) |
| `DELETE` | `/api/hydration/:logId` | Remove a hydration or caffeine log & recalculate team score |
| `GET` | `/api/hydration/:userId/history` | Get 7-day intake history & weekly analytics summary |
| `GET` | `/api/leaderboard?page=1&limit=10` | Get paginated, tie-consistent team leaderboard |
| `GET` | `/api/dashboard/:userId` | Combined dashboard payload for a user |
| `POST` | `/api/migrate-local` | Idempotent one-time import of legacy LocalStorage logs |

---

## Getting Started

### Prerequisites
- Node.js 20+ and npm

### Installation & Development
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in your browser. Express serves both the `/api/*` REST backend and the Vite React frontend on port `3000`.

### Production Build & Run
```bash
npm run build
npm start
```

### Run Automated Tests
```bash
npm test
```
Tests run against isolated temporary SQLite databases and cover hydration formulas, capped team scoring (`100%`, `50%`, `150%` capped, `0%`, mixed goals), tie-consistent ranking, team size bounds (`4–8`), Squad Balance Insight, REST input validation, malformed JSON handling, pagination, and persistence across server restarts.

---

## Future Improvements

- Real-time WebSocket push notifications when teammates overtake rival squads
- Scheduled daily streak rollovers across campus challenge seasons
- Exportable PDF/CSV hydration reports for campus wellness events
- Smart campus bottle RFID/NFC check-in at water refill fountains
