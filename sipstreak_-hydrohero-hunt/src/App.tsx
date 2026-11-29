import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Droplets, RefreshCw, Trophy } from 'lucide-react';
import type {
  ActivityLevel,
  AppView,
  CaffeineLog,
  DashboardPayload,
  GenderOption,
  PaginatedLeaderboardResponse,
  RankedTeam,
  ReminderSettings,
} from './types/hydration';
import {
  createTeam,
  createUser,
  deleteHydrationEntry,
  fetchDashboard,
  fetchLeaderboard,
  fetchTeams,
  fetchUsers,
  joinTeamByInviteCode,
  logHydrationEntry,
  migrateLegacyLocalStorage,
  updateUserProfile,
} from './services/api';
import { isWithinReminderHours } from './utils/hydrationMath';
import {
  loadUiPreferences,
  markLegacyMigrationCompleted,
  readLegacyDataIfUnmigrated,
  saveUiPreferences,
  type UiPreferences,
} from './utils/storage';
import { LandingPage } from './components/LandingPage';
import { AuthPage } from './components/AuthPage';
import { OnboardingPage } from './components/OnboardingPage';
import { SidebarLayout } from './components/SidebarLayout';
import { DashboardPage } from './components/DashboardPage';
import { SquadsPage } from './components/SquadsPage';
import { LeaderboardPage } from './components/LeaderboardPage';
import { AnalyticsPage } from './components/AnalyticsPage';
import { PlantPage } from './components/PlantPage';
import { CampusMapPage } from './components/CampusMapPage';
import { ProfileSettingsPage } from './components/ProfileSettingsPage';

export default function App() {
  const [prefs, setPrefs] = useState<UiPreferences>(() => loadUiPreferences());
  const [activeView, setActiveView] = useState<AppView>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1' || params.get('quicklog')) {
        return 'dashboard';
      }
    }
    return prefs.isAuthenticated ? 'dashboard' : 'landing';
  });

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [leaderboard, setLeaderboard] = useState<PaginatedLeaderboardResponse | null>(null);
  const [leaderboardPage, setLeaderboardPage] = useState<number>(1);
  const [publicTeams, setPublicTeams] = useState<RankedTeam[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [pendingAuthCreds, setPendingAuthCreds] = useState<{
    name: string;
    email: string;
  }>({ name: '', email: '' });

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [overtakeBanner, setOvertakeBanner] = useState<string | null>(null);
  const quicklogHandledRef = useRef(false);
  const migrationAttemptedRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((cur) => (cur === msg ? null : cur));
    }, 3400);
  }, []);

  // Sync dark class on <html>
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', prefs.theme === 'dark');
    }
  }, [prefs.theme]);

  // Persist lightweight UI preferences
  useEffect(() => {
    saveUiPreferences(prefs);
  }, [prefs]);

  const refreshLeaderboard = useCallback(async (page: number) => {
    const lb = await fetchLeaderboard(page, 10);
    setLeaderboard(lb);
    return lb;
  }, []);

  const loadWorkspaceData = useCallback(
    async (userId: string, page = leaderboardPage) => {
      setApiError(null);
      try {
        let dashData: DashboardPayload;
        try {
          dashData = await fetchDashboard(userId);
        } catch {
          // Fall back cleanly to seeded demo account if saved userId no longer exists
          dashData = await fetchDashboard('user-aarav');
          setPrefs((prev) => ({ ...prev, activeUserId: 'user-aarav' }));
        }

        const lbData = await fetchLeaderboard(page, 10);
        setDashboard(dashData);
        setLeaderboard(lbData);
        setPublicTeams(dashData.teams);
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Unable to reach the SipStreak server. Please retry.',
        );
      } finally {
        setLoading(false);
      }
    },
    [leaderboardPage],
  );

  // Initial data bootstrap + ?autostart=1 / ?quicklog=500 + safe one-time LocalStorage migration
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const params =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search)
          : new URLSearchParams();
      const autostart = params.get('autostart') === '1';
      const quicklogAmt = Number(params.get('quicklog'));

      if (!quicklogHandledRef.current && (autostart || (Number.isFinite(quicklogAmt) && quicklogAmt > 0))) {
        quicklogHandledRef.current = true;
        setPrefs((prev) => ({ ...prev, isAuthenticated: true }));
        setActiveView('dashboard');

        if (Number.isFinite(quicklogAmt) && quicklogAmt >= 10 && quicklogAmt <= 5000) {
          try {
            await logHydrationEntry({
              userId: prefs.activeUserId,
              amountMl: Math.round(quicklogAmt),
              drinkType: 'qr',
              label: 'QR Bottle Quick-Log',
            });
            if (!cancelled) {
              showToast(`QR bottle scanned! +${Math.round(quicklogAmt)}ml logged.`);
            }
          } catch {
            // Will still load dashboard cleanly below
          }
        }

        if (typeof window !== 'undefined') {
          window.history.replaceState({}, '', window.location.pathname);
        }
      }

      if (!migrationAttemptedRef.current) {
        migrationAttemptedRef.current = true;
        const legacy = readLegacyDataIfUnmigrated();
        if (legacy) {
          try {
            const migRes = await migrateLegacyLocalStorage({
              userId: prefs.activeUserId,
              user: legacy.user,
              waterLogs: legacy.waterLogs,
              caffeineLogs: legacy.caffeineLogs,
            });
            if (migRes.migrated) {
              markLegacyMigrationCompleted();
              if (!cancelled && migRes.importedLogsCount > 0) {
                showToast(`Migrated ${migRes.importedLogsCount} local logs to SQLite.`);
              }
            }
          } catch {
            // Keep unmigrated flag intact so user doesn't lose data if offline
          }
        }
      }

      if (!cancelled) {
        await loadWorkspaceData(prefs.activeUserId, 1);
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
    // Intentionally run once on mount with initial activeUserId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep publicTeams synced if landing/onboarding is visited before dashboard load finishes
  useEffect(() => {
    if (publicTeams.length > 0) return;
    fetchTeams()
      .then((res) => {
        if (Array.isArray(res.teams)) {
          setPublicTeams(res.teams);
        }
      })
      .catch(() => {
        // Handled by main loader if backend unreachable
      });
  }, [publicTeams.length]);

  // Hourly hydration reminder scheduler (respects permission + daytime hours)
  const effectiveGoalMl = dashboard?.metrics.effectiveGoalMl ?? 2450;
  useEffect(() => {
    if (!prefs.reminders.enabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;

    const intervalMs = Math.max(15, prefs.reminders.intervalMinutes) * 60 * 1000;
    const timer = window.setInterval(() => {
      const hour = new Date().getHours();
      if (isWithinReminderHours(hour, prefs.reminders.startHour, prefs.reminders.endHour)) {
        try {
          new window.Notification('SipStreak Hydration Reminder', {
            body: `Stay on pace for your ${effectiveGoalMl}ml goal today!`,
          });
        } catch {
          // Ignore browsers that block direct Notification constructor calls
        }
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [prefs.reminders, effectiveGoalMl]);

  const handleLogWater = async (
    amountMl: number,
    label: string,
    source = 'custom',
  ) => {
    try {
      const res = await logHydrationEntry({
        userId: prefs.activeUserId,
        amountMl,
        drinkType: source,
        label,
      });
      setDashboard((prev) => ({
        user: res.user,
        waterLogs: res.waterLogs,
        caffeineLogs: res.caffeineLogs,
        metrics: res.metrics,
        activeTeam: res.activeTeam ?? prev?.activeTeam ?? null,
        teams: Array.isArray(res.teams) ? res.teams : (prev?.teams ?? []),
        history: res.history ?? prev?.history ?? {
          series: [],
          weeklyAverageMl: 0,
          bestDay: { day: 'Today', date: '', intakeMl: 0, goalMl: 2450, teamAvgMl: 0, caffeineCount: 0 },
          daysHitGoal: 0,
        },
      }));
      if (Array.isArray(res.teams)) {
        setPublicTeams(res.teams);
      }
      await refreshLeaderboard(leaderboardPage);

      if (res.overtakeMessage) {
        setOvertakeBanner(res.overtakeMessage);
        showToast(res.overtakeMessage);
      } else {
        showToast(`Logged +${amountMl}ml (${label})`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log water intake.');
    }
  };

  const handleDeleteWaterLog = async (id: string) => {
    try {
      const updated = await deleteHydrationEntry(id);
      setDashboard((prev) => ({
        user: updated.user,
        waterLogs: updated.waterLogs,
        caffeineLogs: updated.caffeineLogs,
        metrics: updated.metrics,
        activeTeam: updated.activeTeam ?? prev?.activeTeam ?? null,
        teams: Array.isArray(updated.teams) ? updated.teams : (prev?.teams ?? []),
        history: updated.history ?? prev?.history ?? {
          series: [],
          weeklyAverageMl: 0,
          bestDay: { day: 'Today', date: '', intakeMl: 0, goalMl: 2450, teamAvgMl: 0, caffeineCount: 0 },
          daysHitGoal: 0,
        },
      }));
      if (Array.isArray(updated.teams)) {
        setPublicTeams(updated.teams);
      }
      await refreshLeaderboard(leaderboardPage);
      setOvertakeBanner(null);
      showToast('Removed water entry');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove water log.');
    }
  };

  const handleLogCaffeine = async (drinkType: CaffeineLog['drinkType'], label: string) => {
    try {
      const res = await logHydrationEntry({
        userId: prefs.activeUserId,
        amountMl: 200,
        drinkType,
        label,
      });
      setDashboard((prev) => ({
        user: res.user,
        waterLogs: res.waterLogs,
        caffeineLogs: res.caffeineLogs,
        metrics: res.metrics,
        activeTeam: res.activeTeam ?? prev?.activeTeam ?? null,
        teams: Array.isArray(res.teams) ? res.teams : (prev?.teams ?? []),
        history: res.history ?? prev?.history ?? {
          series: [],
          weeklyAverageMl: 0,
          bestDay: { day: 'Today', date: '', intakeMl: 0, goalMl: 2450, teamAvgMl: 0, caffeineCount: 0 },
          daysHitGoal: 0,
        },
      }));
      if (Array.isArray(res.teams)) {
        setPublicTeams(res.teams);
      }
      await refreshLeaderboard(leaderboardPage);
      setOvertakeBanner(null);
      showToast(`${label} logged (+200ml compensatory water added to target)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to log caffeine intake.');
    }
  };

  const handleDeleteCaffeineLog = async (id: string) => {
    try {
      const updated = await deleteHydrationEntry(id);
      setDashboard((prev) => ({
        user: updated.user,
        waterLogs: updated.waterLogs,
        caffeineLogs: updated.caffeineLogs,
        metrics: updated.metrics,
        activeTeam: updated.activeTeam ?? prev?.activeTeam ?? null,
        teams: Array.isArray(updated.teams) ? updated.teams : (prev?.teams ?? []),
        history: updated.history ?? prev?.history ?? {
          series: [],
          weeklyAverageMl: 0,
          bestDay: { day: 'Today', date: '', intakeMl: 0, goalMl: 2450, teamAvgMl: 0, caffeineCount: 0 },
          daysHitGoal: 0,
        },
      }));
      if (Array.isArray(updated.teams)) {
        setPublicTeams(updated.teams);
      }
      await refreshLeaderboard(leaderboardPage);
      showToast('Removed caffeine log (-200ml offset)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove caffeine log.');
    }
  };

  const handleJoinTeamByCode = async (code: string): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await joinTeamByInviteCode(code, prefs.activeUserId);
      await loadWorkspaceData(prefs.activeUserId, leaderboardPage);
      showToast(res.message);
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to join squad.';
      return { ok: false, message: msg };
    }
  };

  const handleCreateSquad = async (
    name: string,
    description: string,
    maxMembers: number,
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await createTeam({
        teamName: name,
        description,
        maxMembers,
        userId: prefs.activeUserId,
      });
      await loadWorkspaceData(prefs.activeUserId, leaderboardPage);
      showToast(res.message);
      return { ok: true, message: res.message };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create squad.';
      return { ok: false, message: msg };
    }
  };

  const handleCompleteOnboarding = async (payload: {
    name: string;
    email: string;
    age: number;
    weightKg: number;
    gender: GenderOption;
    activityLevel: ActivityLevel;
    teamAction: { type: 'join'; teamId: string } | { type: 'create'; squadName: string };
  }) => {
    const created = await createUser({
      name: payload.name,
      email: payload.email,
      age: payload.age,
      weight: payload.weightKg,
      gender: payload.gender,
      activityLevel: payload.activityLevel,
      ...(payload.teamAction.type === 'join'
        ? { teamId: payload.teamAction.teamId }
        : { squadName: payload.teamAction.squadName }),
    });

    setPrefs((prev) => ({
      ...prev,
      activeUserId: created.user.id,
      isAuthenticated: true,
    }));
    setDashboard(created);
    setPublicTeams(created.teams);
    await refreshLeaderboard(1);
    setLeaderboardPage(1);
    setActiveView('dashboard');
    showToast(`Welcome ${created.user.name}! Daily target calibrated to ${created.user.baseGoalMl} ml.`);
  };

  const handleDemoLogin = async () => {
    setPrefs((prev) => ({
      ...prev,
      activeUserId: 'user-aarav',
      isAuthenticated: true,
    }));
    await loadWorkspaceData('user-aarav', 1);
    setLeaderboardPage(1);
    setActiveView('dashboard');
    showToast('Signed in as Aarav Mehta (Hostel Block B)');
  };

  const handleLoginExisting = async (email: string) => {
    try {
      const { users } = await fetchUsers();
      const normalized = email.trim().toLowerCase();
      const matched = users.find((u) => u.email.toLowerCase() === normalized);
      if (!matched) {
        showToast(`No account found for ${email}. Complete onboarding or try Instant Demo.`);
        setPendingAuthCreds({ name: email.split('@')[0] || '', email });
        setActiveView('onboarding');
        return;
      }

      setPrefs((prev) => ({
        ...prev,
        activeUserId: matched.id,
        isAuthenticated: true,
      }));
      await loadWorkspaceData(matched.id, 1);
      setLeaderboardPage(1);
      setActiveView('dashboard');
      showToast(`Signed in as ${matched.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to sign in right now.');
    }
  };

  const handleToggleTheme = () => {
    setPrefs((prev) => ({
      ...prev,
      theme: prev.theme === 'dark' ? 'light' : 'dark',
    }));
  };

  const handleUpdateProfile = async (updates: {
    name: string;
    weightKg: number;
    activityLevel: ActivityLevel;
  }) => {
    const updated = await updateUserProfile(prefs.activeUserId, {
      name: updates.name,
      weight: updates.weightKg,
      activityLevel: updates.activityLevel,
    });
    setDashboard(updated);
    setPublicTeams(updated.teams);
    await refreshLeaderboard(leaderboardPage);
    showToast(`Profile updated! Daily goal: ${updated.user.baseGoalMl} ml.`);
  };

  const handleUpdateReminders = (next: ReminderSettings) => {
    setPrefs((prev) => ({ ...prev, reminders: next }));
  };

  const handlePageChange = async (nextPage: number) => {
    setLeaderboardPage(nextPage);
    try {
      await refreshLeaderboard(nextPage);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load leaderboard page.');
    }
  };

  const teamsForPublicViews = dashboard?.teams ?? leaderboard?.teams ?? publicTeams;

  // Public screens (Landing, Auth, Onboarding)
  if (activeView === 'landing') {
    return (
      <LandingPage
        onStartJourney={() => setActiveView('auth')}
        onQuickDemo={() => {
          void handleDemoLogin();
        }}
        rankedTeams={teamsForPublicViews}
        theme={prefs.theme}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  if (activeView === 'auth') {
    return (
      <AuthPage
        onBackToLanding={() => setActiveView('landing')}
        onSignUpStart={(creds) => {
          setPendingAuthCreds({ name: creds.name, email: creds.email });
          setActiveView('onboarding');
        }}
        onDemoLogin={() => {
          void handleDemoLogin();
        }}
        onLoginExisting={(email) => {
          void handleLoginExisting(email);
        }}
      />
    );
  }

  if (activeView === 'onboarding') {
    return (
      <OnboardingPage
        initialName={pendingAuthCreds.name}
        initialEmail={pendingAuthCreds.email}
        teams={teamsForPublicViews}
        onCompleteOnboarding={handleCompleteOnboarding}
      />
    );
  }

  if (loading || !dashboard || !leaderboard) {
    return (
      <div className="min-h-screen bg-[#f3f8ff] dark:bg-[#070e1d] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#0d1930] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-sky-100 dark:bg-sky-950/60 text-sky-600 dark:text-cyan-400 flex items-center justify-center mx-auto">
            <Droplets className="w-6 h-6" />
          </div>
          {apiError ? (
            <>
              <h1 className="font-display font-bold text-xl">Server Connection Needed</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">{apiError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  void loadWorkspaceData(prefs.activeUserId, 1);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Connection</span>
              </button>
            </>
          ) : (
            <>
              <h1 className="font-display font-bold text-xl">Loading HydroHero Workspace</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Fetching hydration logs, squad scores, and leaderboard standings...
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <SidebarLayout
        activeView={activeView}
        onNavigate={setActiveView}
        user={dashboard.user}
        theme={prefs.theme}
        onToggleTheme={handleToggleTheme}
        onLogout={() => {
          setPrefs((prev) => ({ ...prev, isAuthenticated: false }));
          setActiveView('landing');
        }}
        effectiveGoalMl={dashboard.metrics.effectiveGoalMl}
        todayIntakeMl={dashboard.metrics.intakeMl}
      >
        {overtakeBanner && activeView !== 'leaderboard' && (
          <div
            role="status"
            className="mb-5 rounded-2xl bg-gradient-to-r from-sky-600 to-cyan-500 text-white px-4 py-3 flex items-center justify-between gap-4 shadow-sm"
          >
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <Trophy className="w-4 h-4 shrink-0" />
              <span>{overtakeBanner}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveView('leaderboard')}
                className="text-xs font-semibold underline underline-offset-4"
              >
                View Podium
              </button>
              <button
                type="button"
                onClick={() => setOvertakeBanner(null)}
                className="text-xs opacity-85 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {activeView === 'dashboard' && (
          <DashboardPage
            user={dashboard.user}
            metrics={dashboard.metrics}
            waterLogs={dashboard.waterLogs}
            caffeineLogs={dashboard.caffeineLogs}
            weeklyAverageMl={dashboard.history.weeklyAverageMl}
            userTeam={dashboard.activeTeam}
            onLogWater={handleLogWater}
            onDeleteWaterLog={handleDeleteWaterLog}
            onLogCaffeine={handleLogCaffeine}
            onDeleteCaffeineLog={handleDeleteCaffeineLog}
            onNavigate={setActiveView}
          />
        )}

        {activeView === 'squads' && (
          <SquadsPage
            user={dashboard.user}
            rankedTeams={dashboard.teams}
            onJoinTeamByCode={handleJoinTeamByCode}
            onCreateSquad={handleCreateSquad}
          />
        )}

        {activeView === 'leaderboard' && (
          <LeaderboardPage
            leaderboard={leaderboard}
            user={dashboard.user}
            overtakeBanner={overtakeBanner}
            onDismissBanner={() => setOvertakeBanner(null)}
            onPageChange={(page) => {
              void handlePageChange(page);
            }}
          />
        )}

        {activeView === 'analytics' && (
          <AnalyticsPage
            summary={dashboard.history}
            effectiveGoalMl={dashboard.metrics.effectiveGoalMl}
            user={dashboard.user}
          />
        )}

        {activeView === 'plant' && (
          <PlantPage
            todayIntakeMl={dashboard.metrics.intakeMl}
            effectiveGoalMl={dashboard.metrics.effectiveGoalMl}
            user={dashboard.user}
            onQuickWater={(amt, lbl) => {
              void handleLogWater(amt, lbl, 'cup');
            }}
          />
        )}

        {activeView === 'map' && <CampusMapPage />}

        {activeView === 'profile' && (
          <ProfileSettingsPage
            user={dashboard.user}
            theme={prefs.theme}
            reminders={prefs.reminders}
            onToggleTheme={handleToggleTheme}
            onUpdateProfile={handleUpdateProfile}
            onUpdateReminders={handleUpdateReminders}
            onSimulateQrScan={async () => {
              await handleLogWater(500, 'QR Bottle Scan', 'qr');
              setActiveView('dashboard');
            }}
          />
        )}
      </SidebarLayout>

      {/* Success Notification Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 text-sm font-semibold shadow-lg border border-slate-700 dark:border-cyan-300"
        >
          <CheckCircle2 className="w-4 h-4 text-cyan-400 dark:text-slate-950 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
