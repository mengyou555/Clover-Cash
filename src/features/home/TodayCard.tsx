import type { Satang } from '../../db/types';
import { useT } from '../../i18n';
import { fitText } from '../../lib/fit';
import { gaugePosition, type DaySummary } from '../../lib/ledger';
import { formatBaht } from '../../lib/money';
import { useAnimatedNumber } from '../../lib/useAnimatedNumber';

interface TodayCardProps {
  summary: DaySummary;
  /** Today's target; 0 = none, so the bar only shows distance from break-even. */
  target?: Satang;
  /** Amount at each end of the bar. Defaults to the same scale the semicircular gauge used. */
  scale?: Satang;
  /** What to call spending that lowers the profit but isn't in the expense total (credit top-ups). */
  hiddenLabel?: string;
}

/** Today's net on a flat bar with break-even in the middle, replacing the taller semicircular gauge. */
export function TodayCard({ summary, target = 0, scale: fixedScale, hiddenLabel }: TodayCardProps) {
  const t = useT();
  const { income, expense, net } = summary;
  const scale = fixedScale || gaugePosition(net, target).scale;
  // Without it, income − expense wouldn't add up to the profit shown.
  const hidden = income - expense - net;
  const loss = net < 0;
  const shownNet = useAnimatedNumber(net);
  const netText = formatBaht(net, { signed: true });
  const half = Math.min(1, Math.abs(net) / scale) * 50;
  // The daily goal lives here, so Home shows today's figure only once.
  const status = target > 0
    ? net >= target ? t('goalReached', { amount: formatBaht(target) }) : t('toGoalOf', { amount: formatBaht(target - net), goal: formatBaht(target) })
    : loss ? t('toBreakEven', { amount: formatBaht(-net) }) : undefined;

  /** ฿0 stays small and grey; a real amount gets its colour and weight. */
  const flow = (label: string, amount: Satang, color: string) => (
    <span className={amount === 0 ? 'text-xs text-muted' : 'text-sm text-muted'}>
      {label}{' '}
      <span className={amount === 0 ? '' : `font-bold ${color}`}>{formatBaht(amount)}</span>
    </span>
  );

  return (
    <section aria-label={t('netToday')} className="rounded-3xl bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-muted">{t('netToday')}</h2>
          <p className="flex flex-wrap items-baseline gap-x-3 tabular-nums">
            {flow(t('income'), income, 'text-income')}
            {flow(t('expense'), expense, 'text-expense')}
            {hidden > 0 && flow(hiddenLabel ?? t('hiddenSpending'), hidden, 'text-expense')}
          </p>
        </div>
        <span className={`shrink-0 font-bold tracking-tight whitespace-nowrap tabular-nums ${fitText(netText, [[9, 'text-3xl'], [12, 'text-2xl']], 'text-xl')} ${loss ? 'text-goal-negative' : 'text-text'}`}>
          {formatBaht(shownNet, { signed: true })}
        </span>
      </div>

      <div
        role="meter"
        aria-label={t('netToday')}
        aria-valuemin={-scale / 100}
        aria-valuemax={scale / 100}
        aria-valuenow={Math.max(-scale, Math.min(scale, net)) / 100}
        aria-valuetext={[netText, status].filter(Boolean).join(' · ')}
        className="relative mt-3 h-2.5 rounded-full bg-surface-3"
      >
        <div
          className={`absolute inset-y-0 transition-[width] duration-700 ease-out ${loss ? 'right-1/2 rounded-l-full bg-goal-negative' : 'left-1/2 rounded-r-full bg-goal-achieved'}`}
          style={{ width: `${half}%` }}
        />
        {/* Break-even */}
        <span className="absolute -inset-y-1 left-1/2 w-0.5 -translate-x-1/2 rounded-full bg-text ring-2 ring-surface" />
      </div>
      {status && <p className="mt-2 text-center text-xs font-semibold text-muted tabular-nums">{status}</p>}
    </section>
  );
}
