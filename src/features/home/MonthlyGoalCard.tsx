import { CalendarRange, CircleCheck, Target } from 'lucide-react';
import type { Satang } from '../../db/types';
import { useT } from '../../i18n';
import { formatBaht } from '../../lib/money';

interface MonthlyGoalCardProps {
  /** This month's net profit so far. */
  net: Satang;
  /** 0 = not set. */
  goal: Satang;
  progressPercent: number;
  dailyTarget: Satang;
}

/**
 * One compact line under the gauge: this month's net vs. the goal, a thin progress bar, and the
 * per-day pace still needed. The goal is set in Settings; nothing shows until it is.
 */
export function MonthlyGoalCard({ net, goal, progressPercent, dailyTarget }: MonthlyGoalCardProps) {
  const t = useT();
  const pct = progressPercent;
  const barPct = Math.max(0, Math.min(100, pct));

  if (goal <= 0) return null;

  return (
    <div
      role="group"
      aria-label={`${t('monthlyGoal')} ${formatBaht(net, { signed: true })} / ${formatBaht(goal)} · ${pct}%`}
      className="mt-2 block w-full rounded-xl bg-surface-2 px-3 py-2.5 text-left"
    >
      {/* Line 1: this month's net (never wraps); the goal and progress go on line 3. */}
      <div className="flex items-center gap-2 text-sm whitespace-nowrap">
        <CalendarRange size={16} className="shrink-0 text-accent" />
        <span className="shrink-0 text-muted">{t('thisMonth')}</span>
        <span className={`min-w-0 truncate font-bold tabular-nums ${net < 0 ? 'text-expense' : 'text-text'}`}>{formatBaht(net, { signed: true })}</span>
        <span className={`ml-auto flex shrink-0 items-center gap-1 font-semibold tabular-nums ${net >= goal ? 'text-income' : 'text-muted'}`}>
          {net >= goal ? <CircleCheck size={15} /> : <Target size={15} />}
          {net >= goal ? t('goalDone') : t('perDayShort', { amount: formatBaht(dailyTarget) })}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
        <div className="h-full rounded-full bg-income transition-[width] duration-700 ease-out" style={{ width: `${barPct}%` }} />
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-xs whitespace-nowrap text-muted tabular-nums">
        <span className="truncate">{t('goalLabelLong', { amount: formatBaht(goal) })}</span>
        <span className="shrink-0">{pct}%</span>
      </div>
    </div>
  );
}
