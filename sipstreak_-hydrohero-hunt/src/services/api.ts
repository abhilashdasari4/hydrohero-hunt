import type {
  ActivityLevel,
  DashboardPayload,
  GenderOption,
  PaginatedLeaderboardResponse,
  RankedTeam,
} from '../types/hydration';

/**
 * Presentation-layer API client.
 * Communicates strictly with the Express REST backend; never accesses SQLite directly.
 */
async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  });

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export function fetchDashboard(userId: string): Promise<DashboardPayload> {
  return requestJson<DashboardPayload>(`/api/dashboard/${encodeURIComponent(userId)}`);
}

export function fetchUsers(): Promise<{ users: Array<{ id: string; name: string; email: string }> }> {
  return requestJson('/api/users');
}

export function createUser(payload: {
  name: string;
  email: string;
  age: number;
  weight: number;
  gender?: GenderOption;
  activityLevel: ActivityLevel;
  teamId?: string;
  squadName?: string;
}): Promise<DashboardPayload> {
  return requestJson<DashboardPayload>('/api/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateUserProfile(
  userId: string,
  payload: {
    name: string;
    weight: number;
    activityLevel: ActivityLevel;
  },
): Promise<DashboardPayload> {
  return requestJson<DashboardPayload>(`/api/users/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function logHydrationEntry(payload: {
  userId: string;
  amountMl: number;
  drinkType: string;
  label: string;
}): Promise<
  DashboardPayload & {
    logId: string;
    team: RankedTeam | null;
    overtakeMessage: string | null;
  }
> {
  return requestJson('/api/hydration', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteHydrationEntry(logId: string): Promise<DashboardPayload> {
  return requestJson<DashboardPayload>(`/api/hydration/${encodeURIComponent(logId)}`, {
    method: 'DELETE',
  });
}

export function fetchTeams(): Promise<{ teams: RankedTeam[] }> {
  return requestJson('/api/teams');
}

export function createTeam(payload: {
  teamName: string;
  description: string;
  maxMembers: number;
  userId: string;
}): Promise<{ message: string; team: RankedTeam }> {
  return requestJson('/api/teams', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function joinTeamByInviteCode(
  inviteCode: string,
  userId: string,
): Promise<{ message: string; team: RankedTeam }> {
  return requestJson(`/api/teams/join/${encodeURIComponent(inviteCode)}`, {
    method: 'POST',
    body: JSON.stringify({ userId }),
  });
}

export function fetchLeaderboard(page = 1, limit = 10): Promise<PaginatedLeaderboardResponse> {
  return requestJson<PaginatedLeaderboardResponse>(
    `/api/leaderboard?page=${encodeURIComponent(String(page))}&limit=${encodeURIComponent(String(limit))}`,
  );
}

export function migrateLegacyLocalStorage(payload: {
  userId: string;
  user?: { weightKg?: number };
  waterLogs?: unknown[];
  caffeineLogs?: unknown[];
}): Promise<{ migrated: boolean; importedLogsCount: number }> {
  return requestJson('/api/migrate-local', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
