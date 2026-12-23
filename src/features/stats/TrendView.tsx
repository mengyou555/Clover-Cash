import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { MonthChart } from '../../components/MonthChart';
import { Segmented } from '../../components/Segmented';
import { db } from '../../db/db';
import { goalsForMonths } from '../../db/monthlyGoals';
import { useT } from '../../i18n';
import { formatMonth, startOfMonth } from '../../lib/datetime';
import { formatBaht } from '../../lib/money';
import { summarizeMonths, monthlyTrend, trimEmptyStart, type TrendMonth } from '../../lib/trend';
import { SummaryCards } from './SummaryCards';

const MONTH_OPTIONS = [3, 6, 12] as const;
type Months = (typeof MONTH_OPTIONS)[number];

/** Income vs. expense for the last 3, 6 or 12 months: paired bars, what was left as a line against the monthly goal, then a table. */
export function TrendView({ today }: { today: number }) {
  const t = useT();
  const [months, setMonths] = useState<Months>(6);
  const from = startOfMonth(today, -(months - 1));
  const txs = useLiveQuery(() => db.transactions.where('datetime').aboveOrEqual(from).toArray(), [from]);
  const data = useMemo(() => trimEmptyStart(monthlyTrend(txs ?? [], today, months)), [txs, today, months]);
  const goals = useLiveQuery(() => goalsForMonths(data.map((m) => m.month)), [data]);
  const [hover, setHover] = useState<number>();

  return (
    <>
      <div className="mt-3">
        <Segmented
          label={t('trend')}
          options={MONTH_OPTIONS.map((n) => ({ value: String(n), label: t('trendMonths', { n }) }))}
          value={String(months)}
          onChange={(n) => { setMonths(Number(n) as Months); setHover(undefined); }}
        />
      </div>
      <SummaryCards summary={summarizeMonths(data)} />
      <section className="mt-3 rounded-2xl bg-surface px-3 pt-4 pb-3">
        <div className="mb-2 flex gap-4 px-1 text-xs font-semibold text-muted">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-income" />{t('income')}</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-expense" />{t('expense')}</span>
        </div>
        <Bars data={data} locale={t.locale} hover={hover} onHover={setHover} />
      </section>

      {/* Two points don't make a trend. */}
      {data.filter((m) => m.income || m.expense || m.net).length >= 3 && <MonthChart
        title={t('trendNetMonthly')}
        points={data.map((m) => ({ month: m.month, value: m.net }))}
        kind="line"
        zero
        color="text-accent"
        targets={goals}
        targetLabel={t('trendGoal')}
      />}

      {/* Table view of the same numbers, newest first */}
      <section className="mt-4 overflow-hidden rounded-2xl bg-surface">
        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-3 px-4 py-2 text-xs font-semibold text-muted">
          <span />
          <span className="text-right">{t('income')}</span>
          <span className="text-right">{t('expense')}</span>
          <span className="text-right">{t('trendNet')}</span>
        </div>
        <ul className="divide-y divide-surface-2">
          {[...data].reverse().map((m) => (
            <li key={m.month} className="grid grid-cols-[1fr_auto_auto_auto] items-baseline gap-x-3 px-4 py-3 text-sm tabular-nums">
              <span className="truncate font-semibold">{formatMonth(m.month, t.locale)}</span>
              <span className="text-right text-income">{formatBaht(m.income)}</span>
              <span className="text-right text-expense">{formatBaht(m.expense)}</span>
              <span className={`text-right font-bold ${m.net < 0 ? 'text-expense' : 'text-text'}`}>{formatBaht(m.net, { signed: true })}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const H = 160;
const W = 320;

function Bars({ data, locale, hover, onHover }: { data: TrendMonth[]; locale: string; hover?: number; onHover: (i?: number) => void }) {
  const max = Math.max(1, ...data.flatMap((m) => [m.income, m.expense]));
  const slot = W / data.length;
  const bar = Math.min(18, slot / 3);
  const y = (v: number) => H - (v / max) * H;
  const tip = hover !== undefined ? data[hover] : undefined;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H + 22}`} className="w-full" role="img" aria-label="trend" onPointerLeave={() => onHover(undefined)}>
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-surface-3" strokeWidth={1} />
        {data.map((m, i) => {
          const cx = slot * i + slot / 2;
          const on = hover === i;
          return (
            <g key={m.month} opacity={hover === undefined || on ? 1 : 0.45}>
              <rect x={cx - bar - 1} y={y(m.income)} width={bar} height={H - y(m.income)} rx={3} className="fill-income" />
              <rect x={cx + 1} y={y(m.expense)} width={bar} height={H - y(m.expense)} rx={3} className="fill-expense" />
              <text x={cx} y={H + 16} textAnchor="middle" className="fill-muted text-[11px]">
                {new Date(m.month).toLocaleDateString(locale, { month: 'short' })}
              </text>
              {/* Hit target: the whole column */}
              <rect x={slot * i} y={0} width={slot} height={H + 22} fill="transparent" onPointerEnter={() => onHover(i)} onClick={() => onHover(on ? undefined : i)} />
            </g>
          );
        })}
      </svg>
      {tip && (
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 rounded-xl bg-surface-3 px-3 py-2 text-xs shadow-lg tabular-nums">
          <div className="font-semibold">{formatMonth(tip.month, locale)}</div>
          <div className="text-income">+{formatBaht(tip.income)}</div>
          <div className="text-expense">−{formatBaht(tip.expense)}</div>
        </div>
      )}
    </div>
  );
}
