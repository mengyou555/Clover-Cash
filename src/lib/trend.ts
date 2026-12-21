import type { Satang, Transaction } from '../db/types';
import { startOfMonth } from './datetime';
import { summarize } from './ledger';

export interface TrendMonth {
  /** Start of the month (epoch ms). */
  month: number;
  income: Satang;
  expense: Satang;
  net: Satang;
}

/** Income / counted expense / net for each of the `months` months ending with the one containing `now`, oldest first. */
export function monthlyTrend(txs: Pick<Transaction, 'type' | 'amount' | 'notExpense' | 'interestAmount' | 'datetime'>[], now: number, months: number): TrendMonth[] {
  const starts = Array.from({ length: months }, (_, i) => startOfMonth(now, i - months + 1));
  return starts.map((month, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : startOfMonth(now, 1);
    return { month, ...summarize(txs.filter((t) => t.datetime >= month && t.datetime < end)) };
  });
}
