import type { Account, Satang, Transaction } from '../db/types';
import { startOfMonth } from './datetime';
import { accountBalance, effectOn, summarize } from './ledger';

export interface MonthPoint {
  /** Start of the month (epoch ms). */
  month: number;
  value: Satang;
}

export interface AccountEntry {
  tx: Transaction;
  /** How much it moved this account. */
  effect: Satang;
  /** The account's balance right after it. */
  after: Satang;
}

export interface AccountMonth {
  month: number;
  /** Sum of the entries that raised the balance, and of those that lowered it (both positive). */
  up: Satang;
  down: Satang;
  days: { day: number; items: AccountEntry[]; net: Satang }[];
}

/** One account's entries by month and day, newest first, each with the balance it left behind. */
export function accountMonths(account: Account, txs: readonly Transaction[]): AccountMonth[] {
  const sorted = [...txs].sort((a, b) => b.datetime - a.datetime);
  let after = accountBalance(account, sorted);
  const months: AccountMonth[] = [];
  for (const tx of sorted) {
    const effect = effectOn(tx, account);
    const month = startOfMonth(tx.datetime);
    const day = new Date(tx.datetime).setHours(0, 0, 0, 0);
    let m = months.at(-1);
    if (m?.month !== month) months.push((m = { month, up: 0, down: 0, days: [] }));
    let d = m.days.at(-1);
    if (d?.day !== day) m.days.push((d = { day, items: [], net: 0 }));
    d.items.push({ tx, effect, after });
    d.net += effect;
    if (effect > 0) m.up += effect;
    else m.down -= effect;
    after -= effect;
  }
  return months;
}

/**
 * Assets minus debts at the end of each of the last `months` months, oldest first. Starts at the month
 * of the first entry. The last point counts every entry, so it equals the total shown on the Assets tab.
 */
export function netWorthTrend(accounts: readonly Account[], txs: readonly Transaction[], now: number, months = 6): MonthPoint[] {
  if (!txs.length) return [];
  const active = accounts.filter((a) => !a.archived);
  const first = startOfMonth(txs.reduce((min, tx) => Math.min(min, tx.datetime), Infinity));
  const points: MonthPoint[] = [];
  for (let i = 1 - months; i <= 0; i++) {
    const month = startOfMonth(now, i);
    if (month < first) continue;
    const end = startOfMonth(now, i + 1);
    const until = i === 0 ? [...txs] : txs.filter((tx) => tx.datetime < end);
    const value = active.reduce((sum, a) => sum + (a.kind === 'asset' ? 1 : -1) * accountBalance(a, until), 0);
    points.push({ month, value });
  }
  return points;
}

/** The six months a category's chart covers: up to the month of the period opened, never past this month. */
export function categoryTrendRange(periodEnd: number, now: number, months = 6): { from: number; to: number } {
  const last = Math.min(startOfMonth(periodEnd - 1), startOfMonth(now));
  return { from: startOfMonth(last, 1 - months), to: startOfMonth(last, 1) };
}

/** A category's total per month in [from, to), oldest first, counted like the totals in History. */
export function categoryTrend(txs: readonly Transaction[], from: number, to: number): MonthPoint[] {
  const points: MonthPoint[] = [];
  for (let month = from; month < to; month = startOfMonth(month, 1)) {
    const end = startOfMonth(month, 1);
    const { income, expense } = summarize(txs.filter((tx) => tx.datetime >= month && tx.datetime < end));
    points.push({ month, value: income + expense });
  }
  return points;
}
