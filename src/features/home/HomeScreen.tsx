import { useEffect, useRef } from 'react';
import { Banknote, CreditCard, PiggyBank, TrendingDown, TrendingUp, type LucideIcon, ScanText, ChevronRight } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { BipolarGauge } from '../../components/BipolarGauge';
import { useBalanceSummary, useDayStart, useDaySummary, useLookups, useMonthTransactions, useRecentTransactions } from '../../db/queries';
import { useSettings } from '../../db/settings';
import type { AccountKind, Satang, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { formatLongDate, startOfMonth } from '../../lib/datetime';
import { useProfileName } from '../../lib/deviceName';
import { FIT_HERO, FIT_SMALL, fitText } from '../../lib/fit';
import { gaugePosition, goalProgress, summarize } from '../../lib/ledger';
import { formatBaht } from '../../lib/money';
import { useAnimatedNumber } from '../../lib/useAnimatedNumber';
import { MonthlyGoalCard } from './MonthlyGoalCard';
import { RECENT_PEEK, RecentSheet } from './RecentSheet';

interface HomeScreenProps {
  /** Opens the entry screen, optionally pre-filled with a typed digit. */
  onQuickAdd: (initialAmount?: string) => void;
  onSeeAll: () => void;
  /** Opens a recent transaction in the editor. */
  onEditTransaction: (tx: Transaction) => void;
  /** Opens the breakdown of every asset or liability. */
  onOpenBalances: (kind: AccountKind) => void;
  /** Opens the oldest slip waiting in the auto-import inbox. */
  onOpenSlipInbox: () => void;
  /** False while the entry screen is open on top. */
  keyboardEnabled: boolean;
}

export function HomeScreen({ onQuickAdd, onSeeAll, onEditTransaction, onOpenBalances, onOpenSlipInbox, keyboardEnabled }: HomeScreenProps) {
  const inboxCount = useLiveQuery(() => db.slipInbox.count(), []) ?? 0;
  const t = useT();
  const { dailyGoal, monthlyGoal } = useSettings();
  const profileName = useProfileName();
  const dayStart = useDayStart();
  const summary = useDaySummary(dayStart) ?? { income: 0, expense: 0, net: 0 };
  const recent = useRecentTransactions(30);
  const balances = useBalanceSummary();
  const lookups = useLookups();
  const monthTxs = useMonthTransactions(startOfMonth(dayStart));
  const monthNet = summarize(monthTxs ?? []).net;

  // PC shortcut: typing a digit (or "+") on Home jumps straight into a new entry.
  const quickAdd = useRef(onQuickAdd);
  quickAdd.current = onQuickAdd;
  useEffect(() => {
    if (!keyboardEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) quickAdd.current(e.key);
      else if (e.key === '+') quickAdd.current();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyboardEnabled]);

  const progress = goalProgress(summary.net, dailyGoal);
  const reached = dailyGoal > 0 && progress >= 1;
  const loss = summary.net < 0;
  const gauge = gaugePosition(summary.net, dailyGoal);
  // Animate in thousandths so the gauge glides instead of jumping.
  const shownGauge = useAnimatedNumber(Math.round(gauge.value * 1000)) / 1000;
  const shownNet = useAnimatedNumber(summary.net);
  const netText = formatBaht(shownNet, { signed: true });
  // Size from the final value so the font doesn't jump while counting.
  const netSize = fitText(formatBaht(summary.net, { signed: true }), FIT_HERO, 'text-2xl');

  const status = loss
    ? { text: t('toBreakEven', { amount: formatBaht(-summary.net) }), color: 'text-expense' }
    : reached
      ? { text: t('goalReached', { amount: formatBaht(dailyGoal) }), color: 'text-income' }
      : dailyGoal > 0
        ? { text: t('toGoal', { amount: formatBaht(dailyGoal - summary.net) }), color: 'text-muted' }
        : undefined;

  /** One cell of the balance strip; tap for the item-by-item breakdown. */
  const balanceCell = (label: string, amount: Satang | undefined, I: LucideIcon, color: string, kind: AccountKind) => {
    const text = amount === undefined ? '—' : formatBaht(amount);
    return (
      <button
        type="button"
        onClick={() => onOpenBalances(kind)}
        className="min-w-0 rounded-2xl bg-surface px-3 py-2.5 text-left transition active:bg-surface-2"
      >
        <div className="flex items-center gap-1 text-xs font-semibold text-muted">
          <I size={14} className={`shrink-0 ${color}`} />
          <span className="truncate">{label}</span>
        </div>
        <div className={`mt-0.5 truncate font-bold tabular-nums ${fitText(text, FIT_SMALL, 'text-xs')} ${(amount ?? 0) < 0 ? 'text-expense' : color === 'text-income' ? 'text-text' : color}`}>
          {text}
        </div>
      </button>
    );
  };

  return (
    <div className="relative mx-auto h-full max-w-md overflow-hidden">
      <div className="h-full overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))]" style={{ paddingBottom: RECENT_PEEK + 16 }}>
        {/* Header: greeting + balances at a glance */}
        <header>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold">{t('greeting', { name: profileName })}</h1>
              <p className="text-sm text-muted">{formatLongDate(Date.now(), t.locale)}</p>
            </div>
            <img src="icon.svg" alt="" className="h-11 w-11 shrink-0 rounded-full" />
          </div>
          {inboxCount > 0 && (
            <button
              type="button"
              onClick={onOpenSlipInbox}
              className="mt-3 flex w-full items-center gap-2 rounded-2xl bg-surface px-4 py-3 text-left font-semibold active:bg-surface-2"
            >
              <ScanText size={20} className="text-accent" />
              <span className="flex-1">{t('slipInbox', { n: inboxCount })}</span>
              <ChevronRight size={18} className="text-muted" />
            </button>
          )}
          <div className="mt-3 grid grid-cols-3 gap-2" aria-label={t('balances')}>
            {balanceCell(t('cashShort'), balances?.cash, Banknote, 'text-income', 'asset')}
            {balanceCell(t('assets'), balances?.assets ?? 0, PiggyBank, 'text-asset', 'asset')}
            {balanceCell(t('liabilities'), balances?.liabilities ?? 0, CreditCard, 'text-liability', 'liability')}
          </div>
        </header>

        {/* Hero: today's net on the bipolar gauge (tap to set the goal) + this month at a glance */}
        <section className="mt-4 rounded-3xl bg-surface px-4 pt-5 pb-4">
          {/* Re-keyed when the goal is reached, so the gauge "pops" once as a reward. Goals are set in Settings. */}
          <div
            key={reached ? 'reached' : 'not-yet'}
            className="block w-full rounded-2xl"
            style={reached ? { animation: 'pop 600ms cubic-bezier(.3,1.6,.5,1)' } : undefined}
          >
            <BipolarGauge
              value={shownGauge}
              leftLabel={formatBaht(-gauge.scale)}
              rightLabel={dailyGoal > 0 ? t('goalLabel', { amount: formatBaht(dailyGoal) }) : formatBaht(gauge.scale)}
              ariaLabel={`${t('netToday')} ${formatBaht(summary.net, { signed: true })}`}
            >
              <span className="text-sm font-semibold text-muted">{t('netToday')}</span>
              <span className={`font-bold tracking-tight whitespace-nowrap tabular-nums ${netSize} ${loss ? 'text-expense' : 'text-text'}`}>
                {netText}
              </span>
              {dailyGoal > 0 && !loss && (
                <span className="text-sm font-bold text-income tabular-nums">{Math.round(progress * 100)}%</span>
              )}
            </BipolarGauge>
          </div>

          {status && (
            <p className={`mt-2 flex min-h-6 items-center justify-center gap-1.5 text-center font-semibold ${status.color}`}>{status.text}</p>
          )}

          {/* Today's income / expense, compact on the lighter inner surface */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
              <TrendingUp size={16} className="shrink-0 text-income" />
              <span className="text-sm text-muted">{t('income')}</span>
              <span className="ml-auto truncate font-bold text-income tabular-nums">{formatBaht(summary.income)}</span>
            </div>
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
              <TrendingDown size={16} className="shrink-0 text-expense" />
              <span className="text-sm text-muted">{t('expense')}</span>
              <span className="ml-auto truncate font-bold text-expense tabular-nums">{formatBaht(summary.expense)}</span>
            </div>
          </div>

          <MonthlyGoalCard net={monthNet} goal={monthlyGoal} />
        </section>
      </div>

      <RecentSheet
        txs={recent}
        {...lookups}
        onSeeAll={onSeeAll}
        onEdit={onEditTransaction}
        onQuickAdd={() => onQuickAdd()}
      />

    </div>
  );
}
