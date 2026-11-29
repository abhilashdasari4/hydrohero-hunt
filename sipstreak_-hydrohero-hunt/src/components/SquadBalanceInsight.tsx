import React from 'react';
import { Activity } from 'lucide-react';
import type { SquadBalanceInsight as SquadBalanceInsightData } from '../types/hydration';

interface SquadBalanceInsightProps {
  teamName: string;
  insight: SquadBalanceInsightData;
  compact?: boolean;
}

/**
 * HYDROHERO SQUAD BALANCE INSIGHT
 * Displays how evenly hydration progress is distributed across squad members
 * using backend-computed team balance metrics.
 */
export const SquadBalanceInsight: React.FC<SquadBalanceInsightProps> = ({
  teamName,
  insight,
  compact = false,
}) => {
  return (
    <section
      aria-label="HydroHero Squad Balance Insight"
      className="rounded-2xl bg-white dark:bg-[#0d1930] border border-slate-200 dark:border-slate-800 p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-sky-600 dark:text-cyan-400 shrink-0" />
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 dark:text-white">
              HydroHero Squad Balance Insight
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {teamName} · Participation Status:{' '}
              <strong className="text-sky-700 dark:text-cyan-400">
                {insight.participationStatus}
              </strong>
            </p>
          </div>
        </div>
      </div>

      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
        {insight.insightMessage}
      </p>

      <div className={`grid grid-cols-2 ${compact ? 'sm:grid-cols-4' : 'lg:grid-cols-4'} gap-3`}>
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Average Completion</div>
          <div className="mt-1 text-lg font-display font-bold font-mono-tabular text-slate-900 dark:text-white">
            {insight.averageCompletionPercent.toFixed(1)}%
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Members at 100% Goal</div>
          <div className="mt-1 text-lg font-display font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
            {insight.goalAchievedCount}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Members Below 50%</div>
          <div className="mt-1 text-lg font-display font-bold font-mono-tabular text-amber-600 dark:text-amber-400">
            {insight.belowHalfCount}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Lowest Member Pace</div>
          <div className="mt-1 text-lg font-display font-bold font-mono-tabular text-slate-900 dark:text-white">
            {insight.lowestCompletionPercent}%
            {insight.lowestMemberName ? (
              <span className="ml-1.5 text-xs font-normal text-slate-500 dark:text-slate-400">
                ({insight.lowestMemberName})
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
};
