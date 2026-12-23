import type { Satang, Transaction } from '../db/types';
import { startOfMonth } from './datetime';
import { summarize, type DaySummary } from './ledger';

export interface TrendMonth {
  /** Start of the month (epoch ms). */
  month: number;
  income: Satang;
  expense: Satang;
  net: Satang;
}

/** The whole stretch added up. */
export function summarizeMonths(data: readonly TrendMonth[]): DaySummary {
  return data.reduce((s, m) => ({ income: s.income + m.income, expense: s.expense + m.expense, net: s.net + m.net }), { income: 0, expense: 0, net: 0 });
}

/** Drops the empty months before the first entry, but keeps at least `min` months. */
export function trimEmptyStart(data: TrendMonth[], min = 3): TrendMonth[] {
  const first = data.findIndex((m) => m.income || m.expense || m.net);
  return data.slice(Math.max(0, Math.min(first < 0 ? data.length : first, data.length - min)));
}

/** Income / counted expense / net for each of the `months` months ending with the one containing `now`, oldest first. */
export function monthlyTrend(txs: Pick<Transaction, 'type' | 'amount' | 'notExpense' | 'interestAmount' | 'datetime'>[], now: number, months: number): TrendMonth[] {
  const starts = Array.from({ length: months }, (_, i) => startOfMonth(now, i - months + 1));
  return starts.map((month, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : startOfMonth(now, 1);
    return { month, ...summarize(txs.filter((t) => t.datetime >= month && t.datetime < end)) };
  });
}
