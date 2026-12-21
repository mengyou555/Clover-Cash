import type { Satang, Transaction } from '../db/types';
import { startOfMonth } from './datetime';
import { summarize } from './ledger';
import { breakdown } from './stats';

export interface MonthComparison {
  /** The chosen month and the one before it, both [from, to). */
  current: { from: number; to: number };
  previous: { from: number; to: number };
  /** The month is still running, so only the same days of the month before are compared. */
  partial: boolean;
}

/**
 * The chosen month against the one before. A running month is compared up to the same day
 * (1–22 Dec with 1–22 Nov), because a whole earlier month would always look bigger; a shorter
 * earlier month is used up to its end.
 */
export function comparisonRanges(month: number, now: number): MonthComparison {
  const from = startOfMonth(month);
  const end = startOfMonth(month, 1);
  const prevFrom = startOfMonth(month, -1);
  const d = new Date(now);
  const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  if (now < from || tomorrow >= end) return { current: { from, to: end }, previous: { from: prevFrom, to: from }, partial: false };
  const p = new Date(prevFrom);
  const sameDay = new Date(p.getFullYear(), p.getMonth(), d.getDate() + 1).getTime();
  return { current: { from, to: tomorrow }, previous: { from: prevFrom, to: Math.min(sameDay, from) }, partial: true };
}

export interface Change {
  now: Satang;
  before: Satang;
  /** now − before */
  diff: Satang;
  /** Whole percent of `before`'s size; undefined when there was nothing before. */
  pct?: number;
}

export function change(now: Satang, before: Satang): Change {
  const diff = now - before;
  return { now, before, diff, ...(before !== 0 && { pct: Math.round((diff / Math.abs(before)) * 100) || 0 }) };
}

type Tx = Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'notExpense' | 'interestAmount' | 'datetime'>;

export interface ComparedMonths {
  income: Change;
  expense: Change;
  /** Spending that lowers profit but isn't in the expense total (credit top-ups). */
  hidden: Change;
  net: Change;
  /** Expense categories, the biggest change first; they add up to `expense`. */
  categories: ({ categoryId: string } & Change)[];
}

export function compareMonths(txs: readonly Tx[], { current, previous }: Pick<MonthComparison, 'current' | 'previous'>): ComparedMonths {
  const within = (r: { from: number; to: number }) => txs.filter((t) => t.datetime >= r.from && t.datetime < r.to);
  const [a, b] = [within(current), within(previous)];
  const [now, before] = [summarize(a), summarize(b)];
  const hidden = (s: typeof now) => s.income - s.expense - s.net;
  const spent = (list: Tx[]) => new Map(breakdown(list.filter((t) => t.type === 'expense' || t.type === 'debt_payment')).rows.map((r) => [r.categoryId, r.amount]));
  const [nowBy, beforeBy] = [spent(a), spent(b)];
  return {
    income: change(now.income, before.income),
    expense: change(now.expense, before.expense),
    hidden: change(hidden(now), hidden(before)),
    net: change(now.net, before.net),
    categories: [...new Set([...nowBy.keys(), ...beforeBy.keys()])]
      .map((categoryId) => ({ categoryId, ...change(nowBy.get(categoryId) ?? 0, beforeBy.get(categoryId) ?? 0) }))
      .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff) || y.now - x.now),
  };
}
