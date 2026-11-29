import type { ReminderSettings, ThemeMode } from '../types/hydration';

const PREFS_KEY = 'sipstreak_ui_prefs_v2';
const LEGACY_STATE_KEY = 'sipstreak_hydrohero_state_v1';
const MIGRATION_DONE_KEY = 'sipstreak_migrated_to_sqlite_v1';

export interface UiPreferences {
  activeUserId: string;
  isAuthenticated: boolean;
  theme: ThemeMode;
  reminders: ReminderSettings;
}

const DEFAULT_PREFS: UiPreferences = {
  activeUserId: 'user-aarav',
  isAuthenticated: false,
  theme: 'light',
  reminders: {
    enabled: false,
    startHour: 8,
    endHour: 21,
    intervalMinutes: 60,
  },
};

export function loadUiPreferences(): UiPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      reminders: { ...DEFAULT_PREFS.reminders, ...(parsed.reminders ?? {}) },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveUiPreferences(prefs: UiPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export interface LegacyLocalStoragePayload {
  user?: { id?: string; weightKg?: number };
  waterLogs?: unknown[];
  caffeineLogs?: unknown[];
}

/**
 * Reads any pre-upgrade LocalStorage hydration logs once so they can be safely transferred to SQLite.
 */
export function readLegacyDataIfUnmigrated(): LegacyLocalStoragePayload | null {
  if (typeof window === 'undefined') return null;
  try {
    if (window.localStorage.getItem(MIGRATION_DONE_KEY) === 'true') {
      return null;
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_STATE_KEY);
    if (!legacyRaw) {
      return null;
    }
    const parsed = JSON.parse(legacyRaw) as LegacyLocalStoragePayload;
    const hasWater = Array.isArray(parsed.waterLogs) && parsed.waterLogs.length > 0;
    const hasCaffeine = Array.isArray(parsed.caffeineLogs) && parsed.caffeineLogs.length > 0;
    if (!hasWater && !hasCaffeine) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function markLegacyMigrationCompleted(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MIGRATION_DONE_KEY, 'true');
  } catch {
    // Ignore storage errors
  }
}
