export type AppView =
  | 'landing'
  | 'auth'
  | 'onboarding'
  | 'dashboard'
  | 'squads'
  | 'leaderboard'
  | 'analytics'
  | 'plant'
  | 'map'
  | 'profile';

export type ThemeMode = 'light' | 'dark';

export type ActivityLevel = 'sedentary' | 'moderate' | 'active' | 'athlete';

export type GenderOption = 'prefer-not-to-say' | 'female' | 'male' | 'non-binary';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  age: number;
  weightKg: number;
  gender?: GenderOption;
  activityLevel: ActivityLevel;
  baseGoalMl: number;
  teamId: string | null;
  streakDays: number;
  longestStreakDays: number;
  onboarded?: boolean;
}

export interface DashboardMetrics {
  intakeMl: number;
  baseGoalMl: number;
  caffeineOffsetMl: number;
  effectiveGoalMl: number;
  remainingWaterMl: number;
  hydrationPercentage: number;
}

export interface WaterLog {
  id: string;
  amountMl: number;
  label: string;
  timestamp: string;
  source?: string;
}

export interface CaffeineLog {
  id: string;
  drinkType: 'coffee' | 'energy-drink';
  label: string;
  offsetMl: number;
  timestamp: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  avatarInitials: string;
  avatarColor: string;
  intakeMl: number;
  goalMl: number;
  completionPercent: number;
  streakDays: number;
  isCurrentUser?: boolean;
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

export interface RankedTeam {
  id: string;
  name: string;
  inviteCode: string;
  description: string;
  maxMembers: number;
  rank: number;
  previousRank?: number;
  teamScore: number;
  totalIntakeMl: number;
  totalGoalMl: number;
  activeMembersCount: number;
  members: TeamMember[];
  balanceInsight: SquadBalanceInsight;
}

export interface DailyHistoryEntry {
  day: string;
  date: string;
  intakeMl: number;
  goalMl: number;
  teamAvgMl: number;
  caffeineCount: number;
}

export interface AnalyticsSummary {
  series: DailyHistoryEntry[];
  weeklyAverageMl: number;
  bestDay: DailyHistoryEntry;
  daysHitGoal: number;
}

export interface DashboardPayload {
  user: UserProfile;
  waterLogs: WaterLog[];
  caffeineLogs: CaffeineLog[];
  metrics: DashboardMetrics;
  activeTeam: RankedTeam | null;
  teams: RankedTeam[];
  history: AnalyticsSummary;
}

export interface PaginatedLeaderboardResponse {
  page: number;
  limit: number;
  totalTeams: number;
  totalPages: number;
  scoreDate: string;
  teams: RankedTeam[];
}

export interface CampusStation {
  id: string;
  name: string;
  building: string;
  floor: string;
  lat: number;
  lng: number;
  status: 'operational' | 'maintenance' | 'busy';
  waterQuality: string;
  availability: string;
  temperature: 'Chilled' | 'Ambient' | 'Filtered';
  isSampleDemo: true;
}

export interface ReminderSettings {
  enabled: boolean;
  startHour: number;
  endHour: number;
  intervalMinutes: number;
  lastRemindedAt?: string;
}

export type PlantStageId = 'seed' | 'sprout' | 'growing' | 'healthy' | 'blooming';

export interface PlantStatus {
  stage: PlantStageId;
  stageLabel: string;
  stageIndex: number;
  isWilted: boolean;
  healthPercent: number;
  message: string;
  nextMilestoneText: string;
}
