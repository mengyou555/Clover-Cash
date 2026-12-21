import { useMemo } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Equal } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ItemAvatar } from '../../components/Icon';
import { db } from '../../db/db';
import { useLookups } from '../../db/queries';
import { useT } from '../../i18n';
import { monthLabel } from '../../i18n/labels';
import { categoryLabel } from '../../lib/categories';
import { compareMonths, comparisonRanges, type Change } from '../../lib/compare';
import { startOfMonth } from '../../lib/datetime';
import { formatBaht } from '../../lib/money';
import type { HistoryFilter } from '../history/HistoryScreen';

interface CompareViewProps {
  today: number;
  /** Any moment in the month shown. */
  month: number;
  onMonth: (month: number) => void;
  onDrill: (filter: HistoryFilter) => void;
}

/** A month against the one before: the totals, then which categories cost more or less. */
export function CompareView({ today, month, onMonth, onDrill }: CompareViewProps) {
  const t = useT();
  const { categories } = useLookups();
  const ranges = useMemo(() => comparisonRanges(month, today), [month, today]);
  const { current, previous, partial } = ranges;
  const txs = useLiveQuery(
    () => db.transactions.where('datetime').between(previous.from, current.to, true, false).toArray(),
    [previous.from, current.to],
  );
  const result = useMemo(() => compareMonths(txs ?? [], ranges), [txs, ranges]);
  const { income, expense, hidden, net } = result;
  const shortMonth = (ms: number) => new Intl.DateTimeFormat(t.locale, { month: 'short' }).format(ms);
  const nothingBefore = !!txs && !txs.some((x) => x.datetime < previous.to);

  const headline = expense.diff === 0 ? t('compareSame')
    : t(expense.diff > 0 ? 'compareMore' : 'compareLess', { amount: formatBaht(Math.abs(expense.diff)) });

  const totals: [string, Change, boolean][] = [
    [t('income'), income, true],
    [t('expense'), expense, false],
    ...(hidden.now || hidden.before ? [[t('hiddenSpending'), hidden, false] as [string, Change, boolean]] : []),
    [t('trendNet'), net, true],
  ];

  return (
    <>
      <div className="mt-3 flex items-center">
        <button type="button" onClick={() => onMonth(startOfMonth(month, -1))} aria-label={t('previous')} className="flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-surface-2">
          <ChevronLeft size={22} />
        </button>
        <span className="flex-1 text-center font-semibold">{monthLabel(t, current.from)}</span>
        <button
          type="button"
          onClick={() => onMonth(startOfMonth(month, 1))}
          disabled={startOfMonth(month) >= startOfMonth(today)}
          aria-label={t('next')}
          className="flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-surface-2 disabled:opacity-25"
        >
          <ChevronRight size={22} />
        </button>
      </div>

      <section className="mt-2 rounded-2xl bg-surface px-4 py-4">
        {nothingBefore ? <p className="font-semibold">{t('compareNoData')}</p> : (
          <p className="flex items-center gap-2 text-lg font-bold">
            <DiffIcon diff={expense.diff} good={expense.diff < 0} size={20} />
            {headline}
          </p>
        )}
        <p className="mt-0.5 text-sm text-muted">{partial ? t('compareSameDays', { day: new Date(current.to - 1).getDate() }) : t('compareWhole')}</p>

        <table className="mt-3 w-full text-sm tabular-nums">
          <thead className="text-xs text-muted">
            <tr>
              <th />
              <th scope="col" className="pb-1 text-right font-semibold">{shortMonth(previous.from)}</th>
              <th scope="col" className="pb-1 text-right font-semibold">{shortMonth(current.from)}</th>
              <th scope="col" className="pb-1 text-right font-semibold">{t('compareDiff')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-2">
            {totals.map(([label, c, moreIsGood]) => (
              <tr key={label}>
                <th scope="row" className="py-2.5 text-left font-semibold">{label}</th>
                <td className="py-2.5 pl-2 text-right text-muted">{formatBaht(c.before)}</td>
                <td className="py-2.5 pl-2 text-right font-semibold">{formatBaht(c.now)}</td>
                <td className={`py-2.5 pl-2 text-right font-bold ${tone(c.diff, c.diff > 0 === moreIsGood)}`}>{formatBaht(c.diff, { signed: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {result.categories.length > 0 && (
        <>
          <h2 className="mt-5 mb-2 px-1 text-sm font-semibold text-muted">{t('compareByCategory')}</h2>
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {result.categories.map((c) => {
              const category = categories.get(c.categoryId);
              const name = categoryLabel(category, categories, t.display);
              return (
                <li key={c.categoryId}>
                  <button
                    type="button"
                    onClick={() => onDrill({ categoryId: c.categoryId, from: current.from, to: current.to, label: `${name} · ${monthLabel(t, current.from)}` })}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2"
                  >
                    <ItemAvatar icon={category?.icon ?? 'receipt'} color={category?.color} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{name}</span>
                      <span className="block truncate text-sm text-muted tabular-nums">{t('compareFromTo', { before: formatBaht(c.before), now: formatBaht(c.now) })}</span>
                    </span>
                    <span className={`shrink-0 text-right font-bold tabular-nums ${tone(c.diff, c.diff < 0)}`}>
                      <span className="flex items-center justify-end gap-1">
                        <DiffIcon diff={c.diff} good={c.diff < 0} size={16} />
                        {formatBaht(Math.abs(c.diff))}
                      </span>
                      <span className="block text-xs font-semibold">
                        {c.diff === 0 ? t('compareEqual') : t(c.diff > 0 ? 'compareUp' : 'compareDown')}
                        {c.diff !== 0 && c.pct !== undefined && ` ${Math.abs(c.pct)}%`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

const tone = (diff: number, good: boolean) => (diff === 0 ? 'text-muted' : good ? 'text-income' : 'text-expense');

function DiffIcon({ diff, good, size }: { diff: number; good: boolean; size: number }) {
  const I = diff === 0 ? Equal : diff > 0 ? ArrowUp : ArrowDown;
  return <I size={size} aria-hidden className={`shrink-0 ${tone(diff, good)}`} />;
}
