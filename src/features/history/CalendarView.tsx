import { useT } from '../../i18n';
import { formatLongDate, startOfMonth, weekdayName } from '../../lib/datetime';
import { compactBaht } from '../../lib/historyFilter';
import type { DaySummary } from '../../lib/ledger';
import { formatBaht } from '../../lib/money';

interface CalendarViewProps {
  /** First moment of the month shown. */
  month: number;
  todayStart: number;
  /** Includes the neighbouring months' days that share a week with this month. */
  totals: ReadonlyMap<number, DaySummary>;
  selected: number | undefined;
  onSelect: (dayStart: number) => void;
}

/** First and one-past-last day of the whole Sunday-to-Saturday weeks that cover the month. */
export function calendarRange(month: number): [from: number, to: number] {
  const d = new Date(month);
  const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return [
    new Date(d.getFullYear(), d.getMonth(), 1 - d.getDay()).getTime(),
    new Date(next.getFullYear(), next.getMonth(), 1 + ((7 - next.getDay()) % 7)).getTime(),
  ];
}

/** Ruled month grid with each day's income and expense; tapping a day lists its entries below. */
export function CalendarView({ month, todayStart, totals, selected, onSelect }: CalendarViewProps) {
  const t = useT();
  const [from, to] = calendarRange(month);
  const first = new Date(from);
  const count = Math.round((to - from) / 86_400_000);
  const lastMonth = startOfMonth(todayStart);

  return (
    <div className="-mx-4 border-b border-surface-3 bg-surface">
      <div className="grid grid-cols-7 text-center text-xs font-semibold text-muted">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className={`py-1.5 ${i === 0 ? 'text-expense' : i === 6 ? 'text-saturday' : ''}`}>{weekdayName(i, t.locale)}</span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: count }, (_, i) => {
          const start = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i).getTime();
          const dayMonth = startOfMonth(start);
          const outside = dayMonth !== month;
          const s = totals.get(start);
          const label = [
            formatLongDate(start, t.locale),
            s?.income ? `${t('income')} ${formatBaht(s.income)}` : '',
            s?.expense ? `${t('expense')} ${formatBaht(s.expense)}` : '',
          ].filter(Boolean).join(' · ');
          return (
            <button
              key={start}
              type="button"
              onClick={() => onSelect(start)}
              // Months ahead can't be opened, as with the month arrows.
              disabled={dayMonth > lastMonth}
              aria-pressed={start === selected}
              aria-label={label}
              className={`flex h-16 min-w-0 flex-col border-t border-surface-3 text-[10px] leading-tight tabular-nums ${i % 7 ? 'border-l' : ''} ${
                start === selected ? 'bg-surface-3' : outside ? 'bg-bg' : 'active:bg-surface-2'}`}
            >
              <span
                className={`w-full px-1.5 py-0.5 text-left text-xs font-semibold ${
                  start === todayStart ? 'bg-text text-bg' : outside ? 'text-muted' : i % 7 === 0 ? 'text-expense' : i % 7 === 6 ? 'text-saturday' : ''}`}
              >
                {new Date(start).getDate()}
              </span>
              <span className={`mt-auto flex w-full flex-col items-end px-1 pb-1 ${outside ? 'opacity-60' : ''}`}>
                {!!s?.income && <span className="text-income">{compactBaht(s.income)}</span>}
                {!!s?.expense && <span className="text-expense">{compactBaht(s.expense)}</span>}
                {/* Only transfers or entries hidden from the totals that day. */}
                {s && !s.income && !s.expense && <span className="h-1 w-1 rounded-full bg-muted" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
