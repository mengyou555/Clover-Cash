import { useId, useState } from 'react';
import { CalendarDays, CalendarRange, ChevronDown, CircleCheck, Clock, Flag, Sun, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { useT, type MessageKey } from '../../i18n';
import { computeGoal, type Goal, type GoalKind, type GoalStatus } from '../../lib/goals';
import { formatShortDate } from '../../lib/datetime';
import { formatBaht } from '../../lib/money';

const KIND_ICON: Record<GoalKind, LucideIcon> = { daily: Sun, weekly: CalendarDays, monthly: CalendarRange, deadline: Flag };

/** Each status has its own icon and wording, so colour is never the only signal. */
const STATUS: Record<GoalStatus, { text: string; bar: string; icon: LucideIcon; label: MessageKey }> = {
  achieved: { text: 'text-goal-achieved', bar: 'bg-goal-achieved', icon: CircleCheck, label: 'goalDone' },
  'on-track': { text: 'text-goal-on-track', bar: 'bg-goal-on-track', icon: TrendingUp, label: 'goalOnTrack' },
  behind: { text: 'text-goal-behind', bar: 'bg-goal-behind', icon: Clock, label: 'goalBehind' },
  negative: { text: 'text-goal-negative', bar: 'bg-goal-negative', icon: TrendingDown, label: 'goalNegative' },
};

interface GoalRowProps {
  goal: Goal;
  now?: number;
}

/** One goal on a single line; tapping it unfolds the amounts, what is left and the pace. */
export function GoalRow({ goal, now }: GoalRowProps) {
  const t = useT();
  const detailsId = useId();
  const [open, setOpen] = useState(false);
  const p = computeGoal(goal, now);
  const s = STATUS[p.status];
  const KindIcon = KIND_ICON[goal.kind];
  const StatusIcon = s.icon;
  const achieved = p.status === 'achieved';

  const percentFormat = new Intl.NumberFormat(t.locale, { style: 'percent' });
  // Same minus sign as formatBaht.
  const percent = (n: number) => percentFormat.format(n / 100).replace('-', '−');
  const percentText = p.percent === undefined ? '' : percent(p.percent);
  const amounts = `${formatBaht(goal.current)} / ${formatBaht(goal.target)}`;
  const help = achieved
    ? p.surplus > 0 ? t('goalSurplus', { amount: formatBaht(p.surplus) }) : undefined
    : t('toGoal', { amount: formatBaht(p.remaining) });
  // Rounded up to whole baht, like the monthly pace, so meeting it every day does reach the goal.
  const resetDay = goal.startDate && (goal.kind === 'weekly' || goal.kind === 'monthly')
    ? [t('goalCountedFrom', { date: formatShortDate(new Date(`${goal.startDate}T00:00`).getTime(), t.locale) })] : [];
  const pace = p.daysLeft === undefined ? resetDay : p.daysLeft === 0 ? [t('goalEnded')] : [
    t('goalDaysLeft', { days: p.daysLeft }),
    ...(p.requiredPerDay ? [t('goalNeedPerDay', { amount: formatBaht(Math.ceil(p.requiredPerDay / 100) * 100) })] : []),
  ];
  const expected = goal.kind === 'deadline' && !achieved ? p.expectedProgress : undefined;
  const expectedText = expected === undefined ? undefined : t('goalExpectedNow', { percent: percent(Math.round(expected * 100)) });

  const summary = [goal.label, amounts, percentText, t(s.label)].filter(Boolean).join(' · ');

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        aria-expanded={open}
        aria-controls={open ? detailsId : undefined}
        aria-label={summary}
        className="flex min-h-11 w-full items-center gap-2 text-left text-sm whitespace-nowrap tabular-nums"
      >
        <KindIcon size={16} aria-hidden className="shrink-0 text-muted" />
        <span className="w-20 shrink-0 truncate font-semibold">{goal.label}</span>
        <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3">
          <span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${s.bar}`} style={{ width: `${p.progress * 100}%` }} />
        </span>
        <span className={`min-w-11 shrink-0 text-right font-bold ${s.text}`}>{percentText}</span>
        <StatusIcon size={14} aria-hidden className={`shrink-0 ${s.text}`} />
        <ChevronDown size={16} aria-hidden className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id={detailsId} className="space-y-1 pb-3 pl-6 text-xs text-muted tabular-nums">
          <p className="text-sm">
            <span className={`font-bold ${goal.current < 0 ? 'text-goal-negative' : 'text-text'}`}>{formatBaht(goal.current)}</span>
            {' / '}{formatBaht(goal.target)}
          </p>
          <p>
            <span className={`font-semibold ${s.text}`}>{t(s.label)}</span>
            {help && ` · ${help}`}
          </p>
          {pace.length > 0 && <p className="font-semibold text-text">{pace.join(' · ')}</p>}
          {expectedText && <p>{expectedText}</p>}
        </div>
      )}
    </li>
  );
}
