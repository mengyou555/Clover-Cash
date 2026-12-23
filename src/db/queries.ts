import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { startOfDay, startOfMonth } from '../lib/datetime';
import { accountBalance, balanceSummary, monthlyGoalStatus, summarize, type DaySummary } from '../lib/ledger';
import { allAccountTransactions, transactionsForAccount } from './transactions';
import { db } from './db';
import { buildTemplates } from '../lib/templates';
import { categoryFamilyIds } from '../lib/categories';
import { monthlyAdvice } from '../lib/advice';
import { netWorthTrend } from '../lib/accountTrend';
import { monthlyGoalId, type Account, type Category, type Tag, type Transaction, type TransactionType } from './types';
import { currentMonthlyGoal } from './monthlyGoals';
import { currentWeeklyGoal, startOfWeek } from './timedGoals';

/** Local midnight today; rolls over at midnight while the app stays open. */
export function useDayStart(): number {
  const [dayStart, setDayStart] = useState(() => startOfDay(Date.now()));
  useEffect(() => {
    const id = setInterval(() => {
      const s = startOfDay(Date.now());
      setDayStart((prev) => (prev === s ? prev : s));
    }, 60_000);
    return () => clearInterval(id);
  }, []);
  return dayStart;
}

/** Live income / expense / debt-interest / net for the day starting at `dayStart`. */
export function useDaySummary(dayStart: number): DaySummary | undefined {
  return useLiveQuery(async () => {
    const nextDay = new Date(dayStart);
    nextDay.setDate(nextDay.getDate() + 1);
    const [income, expense, debtPayments] = await Promise.all(
      (['income', 'expense', 'debt_payment'] as const).map((type) =>
        db.transactions.where('[type+datetime]').between([type, dayStart], [type, nextDay.getTime()], true, false).toArray(),
      ),
    );
    return summarize([...income, ...expense, ...debtPayments]);
  }, [dayStart]);
}

export function useRecentTransactions(limit: number) {
  return useLiveQuery(() => db.transactions.orderBy('datetime').reverse().limit(limit).toArray(), [limit]);
}

/** All entries in [from, to), newest first. */
export function useTransactionsBetween(from: number, to: number) {
  return useLiveQuery(() => db.transactions.where('datetime').between(from, to, true, false).reverse().toArray(), [from, to]);
}

/** One category's entries in [from, to), newest first (Stats → History drill-down). */
export function useCategoryTransactions(categoryId: string, from: number, to: number) {
  return useLiveQuery(
    async () => {
      const categories = new Map((await db.categories.toArray()).map((category) => [category.id, category]));
      const ids = categoryFamilyIds(categoryId, categories);
      const txs = await Promise.all(ids.map((id) =>
        db.transactions.where('categoryId').equals(id).filter((t) => t.datetime >= from && t.datetime < to).toArray(),
      ));
      return txs.flat().sort((a, b) => b.datetime - a.datetime);
    },
    [categoryId, from, to],
  );
}

/** Entries of one type in [from, to), via the [type+datetime] index. */
export function useRangeTransactions(type: 'income' | 'expense', from: number, to: number) {
  return useLiveQuery(
    async () => {
      const types = type === 'expense' ? ['expense', 'debt_payment'] as const : ['income'] as const;
      const rows = await Promise.all(types.map((entryType) =>
        db.transactions.where('[type+datetime]').between([entryType, from], [entryType, to], true, false).toArray(),
      ));
      return rows.flat();
    },
    [type, from, to],
  );
}

export interface DashboardCalculation {
  today: DaySummary;
  month: DaySummary;
  balances: { assets: number; liabilities: number; cash: number | undefined };
  monthlyGoal: number;
  goalProgressPercent: number;
  remainingDays: number;
  dynamicDailyTarget: number;
  todayNetProfit: number;
  remainingTodayTarget: number;
  gaugeMax: number;
  weeklyGoal: number;
  /** Categories behind today's spending that lowers profit but isn't in the expense total. */
  todayHiddenCategoryIds: string[];
  weeklyNet: number;
  /** This month's net that counts towards the goal: the whole month, or since the goal was reset. */
  monthlyNet: number;
  /** When the week's / month's goal was reset, if it was. */
  weeklyResetAt?: number;
  monthlyResetAt?: number;
  timedGoal: number;
  timedNet: number;
  timedGoalRemaining: number;
}

/** Rebuilds dashboard figures and account balances directly from transactions and opening balances. */
export async function recalculateAll(now = Date.now()): Promise<DashboardCalculation> {
  const dayStart = startOfDay(now);
  const nextDay = new Date(dayStart);
  nextDay.setDate(nextDay.getDate() + 1);
  const monthStart = startOfMonth(now);
  const [transactions, accounts, goal, weeklyGoal, timedGoal, cash] = await Promise.all([
    db.transactions.toArray(),
    db.accounts.toArray(),
    currentMonthlyGoal(now),
    currentWeeklyGoal(now),
    db.timedGoals.get('custom'),
    db.settings.get('cashAccountId'),
  ]);
  const todayTxs = transactions.filter((tx) => tx.datetime >= dayStart && tx.datetime < nextDay.getTime());
  const today = summarize(todayTxs);
  const month = summarize(transactions.filter((tx) => tx.datetime >= monthStart && tx.datetime < startOfMonth(now, 1)));
  const monthlyResetAt = goal?.resetAt;
  const monthlyNet = monthlyResetAt === undefined ? month.net
    : summarize(transactions.filter((tx) => tx.datetime >= Math.max(monthStart, monthlyResetAt) && tx.datetime < startOfMonth(now, 1))).net;
  const status = monthlyGoalStatus(monthlyNet, goal?.targetAmount ?? 0, now);
  const dynamicDailyTarget = status.perDay;
  const todayNetProfit = today.net;
  const weekStart = startOfWeek(now);
  const weekEnd = weekStart + 7 * 86_400_000;
  const weeklyNet = summarize(transactions.filter((tx) => tx.datetime >= Math.max(weekStart, weeklyGoal?.resetAt ?? 0) && tx.datetime < weekEnd)).net;
  const timedNet = timedGoal
    ? summarize(transactions.filter((tx) => tx.datetime >= timedGoal.startDate && tx.datetime <= timedGoal.endDate)).net
    : 0;
  return {
    today,
    todayHiddenCategoryIds: [...new Set(todayTxs.flatMap((tx) => (tx.type === 'expense' && tx.notExpense && tx.categoryId ? [tx.categoryId] : [])))],
    month,
    balances: balanceSummary(accounts, transactions, (cash?.value as string | undefined) ?? ''),
    monthlyGoal: goal?.targetAmount ?? 0,
    goalProgressPercent: goal?.targetAmount ? Math.round((monthlyNet / goal.targetAmount) * 100) : 0,
    remainingDays: status.daysLeft,
    dynamicDailyTarget,
    todayNetProfit,
    remainingTodayTarget: Math.max(0, dynamicDailyTarget - todayNetProfit),
    gaugeMax: dynamicDailyTarget > 0 ? Math.max(50_000, Math.ceil((dynamicDailyTarget * 1.5) / 50_000) * 50_000) : 0,
    weeklyGoal: weeklyGoal?.targetAmount ?? 0,
    weeklyNet,
    monthlyNet,
    weeklyResetAt: weeklyGoal?.resetAt,
    monthlyResetAt,
    timedGoal: timedGoal?.targetAmount ?? 0,
    timedNet,
    timedGoalRemaining: timedGoal ? Math.max(0, timedGoal.targetAmount - timedNet) : 0,
  };
}

/** Dexie live queries rerun this calculation after any transaction, account, or goal write. */
export function useDashboardCalculation(dayStart: number) {
  const monthStart = startOfMonth(dayStart);
  const monthDate = new Date(monthStart);
  const id = monthlyGoalId(monthDate.getFullYear(), monthDate.getMonth() + 1);
  return useLiveQuery(() => recalculateAll(), [dayStart, id]);
}

export function filterByTag(txs: Transaction[], tagId?: string): Transaction[] {
  return tagId ? txs.filter((tx) => tx.tagIds?.includes(tagId)) : txs;
}

/** One-tap entry templates for a type, learned from the last 60 days. */
export function useEntryTemplates(type: TransactionType) {
  return useLiveQuery(async () => {
    const now = Date.now();
    const recent = await db.transactions
      .where('[type+datetime]')
      .between([type, now - 60 * 86_400_000], [type, Infinity])
      .toArray();
    return buildTemplates(recent);
  }, [type]);
}

/**
 * Notes the rider typed before, newest first and without repeats: for the chosen category when
 * there is one, otherwise for the entry type. Feeds the one-tap suggestions under the note field.
 */
export function useRecentNotes(type: TransactionType, categoryId: string | undefined, max = 6) {
  return useLiveQuery(async () => {
    const txs = categoryId
      ? await db.transactions.where('categoryId').equals(categoryId).toArray()
      : await db.transactions.where('[type+datetime]').between([type, -Infinity], [type, Infinity]).toArray();
    return recentNotes(txs, max);
  }, [type, categoryId, max]);
}

/** Distinct non-empty notes, most recently used first. */
export function recentNotes(txs: Pick<Transaction, 'note' | 'datetime'>[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tx of [...txs].sort((a, b) => b.datetime - a.datetime)) {
    const note = tx.note?.trim();
    if (!note || seen.has(note)) continue;
    seen.add(note);
    out.push(note);
    if (out.length >= max) break;
  }
  return out;
}

/** Live balance of one account; recalculated whenever any linked entry changes. */
export function useAccountBalance(accountId: string | undefined) {
  return useLiveQuery(async () => {
    if (!accountId) return undefined;
    const account = await db.accounts.get(accountId);
    if (!account) return undefined;
    return accountBalance(account, await transactionsForAccount(accountId));
  }, [accountId]);
}

/** Live balances of every account. */
export function useAccountBalances() {
  return useLiveQuery(async () => {
    const [accounts, linked] = await Promise.all([db.accounts.toArray(), allAccountTransactions()]);
    return new Map(accounts.map((a) => [a.id, accountBalance(a, linked)]));
  }, []);
}

/** Live active accounts with their balances, in list order (for top assets and the breakdown). */
export function useAccountsWithBalances() {
  return useLiveQuery(async () => {
    const [accounts, linked] = await Promise.all([db.accounts.orderBy('order').toArray(), allAccountTransactions()]);
    return accounts.filter((a) => !a.archived).map((account) => ({ account, balance: accountBalance(account, linked) }));
  }, []);
}

/** Live assets minus debts at the end of each recent month. */
export function useNetWorthTrend(dayStart: number) {
  return useLiveQuery(async () => {
    const [accounts, linked] = await Promise.all([db.accounts.toArray(), allAccountTransactions()]);
    return netWorthTrend(accounts, linked, dayStart);
  }, [dayStart]);
}

/** Live advice for the month containing `dayStart`. */
export function useAdvice(dayStart: number) {
  return useLiveQuery(async () => {
    const [dashboard, txs, categories, accounts] = await Promise.all([
      recalculateAll(),
      db.transactions.where('datetime').aboveOrEqual(startOfMonth(dayStart, -3)).toArray(),
      db.categories.toArray(),
      db.accounts.toArray(),
    ]);
    return monthlyAdvice({
      txs, accounts, today: dayStart,
      categories: new Map(categories.map((c) => [c.id, c])),
      assets: dashboard.balances.assets,
      liabilities: dashboard.balances.liabilities,
      goal: { target: dashboard.monthlyGoal, net: dashboard.monthlyNet, perDay: dashboard.dynamicDailyTarget, daysLeft: dashboard.remainingDays },
    });
  }, [dayStart]);
}

/** Live Total Assets / Total Liabilities / Cash Balance for the Home dashboard. */
export function useBalanceSummary() {
  return useLiveQuery(async () => {
    const [accounts, linked, cash] = await Promise.all([
      db.accounts.toArray(),
      allAccountTransactions(),
      db.settings.get('cashAccountId'),
    ]);
    return balanceSummary(accounts, linked, (cash?.value as string | undefined) ?? '');
  }, []);
}

/** id → category/account maps for rendering transaction rows. */
export function useLookups() {
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), []);
  const tags = useLiveQuery(() => db.tags.toArray(), []);
  return useMemo(
    () => ({
      categories: new Map<string, Category>((categories ?? []).map((c) => [c.id, c])),
      accounts: new Map<string, Account>((accounts ?? []).map((a) => [a.id, a])),
      tags: new Map<string, Tag>((tags ?? []).map((tag) => [tag.id, tag])),
    }),
    [categories, accounts, tags],
  );
}
