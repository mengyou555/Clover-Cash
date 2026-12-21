import { useEffect, useRef } from 'react';
import { Banknote, CreditCard, PiggyBank, type LucideIcon, ScanText, ChevronRight, Settings } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { useDashboardCalculation, useDayStart, useLookups, useRecentTransactions } from '../../db/queries';
import { useSettings } from '../../db/settings';
import { useLimits } from '../../db/limits';
import { useTimedGoal } from '../../db/timedGoals';
import type { AccountKind, Satang, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { formatLongDate } from '../../lib/datetime';
import { useProfileName } from '../../lib/deviceName';
import { FIT_SMALL, fitText } from '../../lib/fit';
import { LimitAlert } from '../../components/LimitRow';
import { goalsFromDashboard } from '../../lib/goals';
import { formatBaht } from '../../lib/money';
import { GoalCard } from './GoalCard';
import { RECENT_PEEK, RecentSheet } from './RecentSheet';
import { TodayCard } from './TodayCard';

interface HomeScreenProps {
  /** Opens the entry screen, optionally pre-filled with a typed digit. */
  onQuickAdd: (initialAmount?: string) => void;
  onSeeAll: () => void;
  /** Opens this month's entries of one category. */
  onOpenLimit: (categoryId: string) => void;
  /** Checks for new slips and bank notifications now; missing where the phone can't do that. */
  onRefresh?: () => Promise<void>;
  /** Opens a recent transaction in the editor. */
  onEditTransaction: (tx: Transaction) => void;
  /** Opens the breakdown of every asset or liability. */
  onOpenBalances: (kind: AccountKind) => void;
  /** Opens the oldest slip waiting in the auto-import inbox. */
  onOpenSlipInbox: () => void;
  onOpenSettings: () => void;
  /** False while the entry screen is open on top. */
  keyboardEnabled: boolean;
}

export function HomeScreen({ onQuickAdd, onSeeAll, onEditTransaction, onOpenBalances, onOpenSlipInbox, onOpenSettings, onRefresh, onOpenLimit, keyboardEnabled }: HomeScreenProps) {
  const inboxCount = useLiveQuery(() => db.slipInbox.count(), []) ?? 0;
  const t = useT();
  const { dailyGoal, cashAccountId, hiddenBalanceAccountIds } = useSettings();
  const profileName = useProfileName();
  const dayStart = useDayStart();
  const calculation = useDashboardCalculation(dayStart);
  const summary = calculation?.today ?? { income: 0, expense: 0, net: 0 };
  const recent = useRecentTransactions(30);
  const balances = calculation?.balances;
  const lookups = useLookups();
  const monthlyGoal = calculation?.monthlyGoal ?? 0;
  const timedGoal = useTimedGoal('custom', dayStart);
  // Only the limits that need attention; all of them are in Settings.
  const limits = useLimits(dayStart)?.filter((s) => s.level !== 'ok');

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

  const hiddenIds = calculation?.todayHiddenCategoryIds ?? [];
  const hiddenCategory = hiddenIds.length === 1 ? lookups.categories.get(hiddenIds[0]) : undefined;
  const activeDailyTarget = monthlyGoal > 0 ? calculation?.dynamicDailyTarget ?? 0 : dailyGoal;
  const reached = activeDailyTarget > 0 && summary.net >= activeDailyTarget;
  const goals = calculation
    ? goalsFromDashboard(calculation, dailyGoal, timedGoal, {
        daily: t('today'), weekly: t('goalWeek'), monthly: t('thisMonth'), deadline: t('goalDeadline'),
      })
    : [];

  /** One cell of the balance strip; tap for the item-by-item breakdown. */
  const balanceCell = (label: string, amount: Satang | undefined, I: LucideIcon, color: string, kind: AccountKind, hidden = false) => {
    const text = amount === undefined ? '—' : hidden ? t('hiddenBalance') : formatBaht(amount);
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
      <div className="h-full overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))]" style={{ paddingBottom: RECENT_PEEK + 8 }}>
        {/* Header: greeting + balances at a glance */}
        <header>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-bold">{t('greeting', { name: profileName })}</h1>
              <p className="text-sm text-muted">{formatLongDate(Date.now(), t.locale)}</p>
            </div>
            <img src="icon.svg" alt="" className="h-11 w-11 shrink-0 rounded-full" />
            <button type="button" onClick={onOpenSettings} aria-label={t('navSettings')} className="-ml-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-muted active:bg-surface-2">
              <Settings size={22} />
            </button>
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
            {balanceCell(t('cashShort'), balances?.cash, Banknote, 'text-income', 'asset', hiddenBalanceAccountIds.includes(cashAccountId))}
            {balanceCell(t('assets'), balances?.assets ?? 0, PiggyBank, 'text-asset', 'asset')}
            {balanceCell(t('liabilities'), balances?.liabilities ?? 0, CreditCard, 'text-liability', 'liability')}
          </div>
        </header>

        <div className="mt-2 space-y-2">
          {/* Re-keyed when the goal is reached, so the card "pops" once as a reward. Goals are set in Settings. */}
          <div key={reached ? 'reached' : 'not-yet'} style={reached ? { animation: 'pop 600ms cubic-bezier(.3,1.6,.5,1)' } : undefined}>
            <TodayCard summary={summary} target={activeDailyTarget} scale={calculation?.gaugeMax} hiddenLabel={hiddenCategory && t.display(hiddenCategory.name)} />
          </div>
          <GoalCard goals={goals} />
          {!!limits?.length && (
            <section aria-label={t('limits')} className="divide-y divide-surface-2 rounded-3xl bg-surface px-4 py-1">
              {limits.map((s) => <LimitAlert key={s.category.id} status={s} onClick={() => onOpenLimit(s.category.id)} />)}
            </section>
          )}
        </div>
      </div>

      <RecentSheet
        txs={recent}
        {...lookups}
        onSeeAll={onSeeAll}
        onRefresh={onRefresh}
        onEdit={onEditTransaction}
        onQuickAdd={() => onQuickAdd()}
      />

    </div>
  );
}
