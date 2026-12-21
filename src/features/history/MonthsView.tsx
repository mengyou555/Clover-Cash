import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { startOfWeek } from '../../db/timedGoals';
import { useT } from '../../i18n';
import { formatMonth, formatShortDate, startOfMonth } from '../../lib/datetime';
import type { DaySummary } from '../../lib/ledger';
import { formatBaht } from '../../lib/money';

interface MonthsViewProps {
  /** Any moment in the year shown. */
  year: number;
  todayStart: number;
  totals: ReadonlyMap<number, DaySummary>;
  /** Keyed by the week's Monday. */
  weekTotals: ReadonlyMap<number, DaySummary>;
  onOpen: (month: number) => void;
}

const EMPTY: DaySummary = { income: 0, expense: 0, net: 0 };
const addDays = (ms: number, days: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
};

/**
 * The year month by month, newest first; the arrow on the left unfolds a month into whole weeks
 * (Monday to Sunday, like the weekly goal), so weeks at either end include days next door.
 */
export function MonthsView({ year, todayStart, totals, weekTotals, onOpen }: MonthsViewProps) {
  const t = useT();
  const thisMonth = startOfMonth(todayStart);
  const thisWeek = startOfWeek(todayStart);
  const [open, setOpen] = useState<number | undefined>(thisMonth);
  const january = new Date(new Date(year).getFullYear(), 0, 1).getTime();
  // Anything still ahead shows only if something is recorded in it.
  const months = Array.from({ length: 12 }, (_, i) => startOfMonth(january, 11 - i)).filter((m) => m <= thisMonth || totals.has(m));

  const weeksOf = (month: number) => {
    const weeks: number[] = [];
    const end = startOfMonth(month, 1);
    for (let w = startOfWeek(month); w < end; w = addDays(w, 7)) if (w <= todayStart || weekTotals.has(w)) weeks.unshift(w);
    return weeks;
  };
  const amounts = (s: DaySummary) => (
    <span className="ml-auto shrink-0 text-right text-sm tabular-nums">
      <span className="block">
        <span className="text-income">{formatBaht(s.income)}</span>
        <span className="ml-3 text-expense">{formatBaht(s.expense)}</span>
      </span>
      <span className="block text-xs text-muted">{t('net')} {formatBaht(s.net, { signed: true })}</span>
    </span>
  );

  return (
    <ul className="-mx-4 divide-y divide-surface-3 border-b border-surface-3 bg-surface">
      {months.map((m) => {
        const name = formatMonth(m, t.locale);
        return (
          <li key={m}>
            <div className="flex items-stretch">
              <button
                type="button"
                onClick={() => setOpen(open === m ? undefined : m)}
                aria-expanded={open === m}
                aria-label={t('weeksOf', { month: name })}
                className="flex w-12 shrink-0 items-center justify-center text-muted active:bg-surface-2"
              >
                <ChevronDown size={20} className={`transition-transform ${open === m ? 'rotate-180' : ''}`} />
              </button>
              <button type="button" onClick={() => onOpen(m)} className="flex min-w-0 flex-1 items-center gap-2 py-3 pr-3 text-left active:bg-surface-2">
                <span className={`truncate font-semibold ${m === thisMonth ? 'text-accent' : ''}`}>{name}</span>
                {amounts(totals.get(m) ?? EMPTY)}
                <ChevronRight size={18} className="shrink-0 text-muted" />
              </button>
            </div>
            {open === m && (
              <ul className="divide-y divide-surface-3 border-t border-surface-3 bg-bg">
                {weeksOf(m).map((w) => (
                  <li key={w} className={`flex items-center gap-2 py-2.5 pr-10 pl-12 ${w === thisWeek ? 'bg-accent/15' : ''}`}>
                    <span className="min-w-0 text-sm">
                      {formatShortDate(w, t.locale)} – {formatShortDate(addDays(w, 6), t.locale)}
                      {w === thisWeek && <span className="block text-xs font-semibold text-accent">{t('thisWeek')}</span>}
                    </span>
                    {amounts(weekTotals.get(w) ?? EMPTY)}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
