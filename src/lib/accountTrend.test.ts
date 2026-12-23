import { describe, expect, it } from 'vitest';
import type { Account, Transaction } from '../db/types';
import { accountMonths, categoryTrend, categoryTrendRange, netWorthTrend } from './accountTrend';
import { accountBalance } from './ledger';

const at = (month: number, day: number, hour = 12) => new Date(2026, month - 1, day, hour).getTime();
const account = (id: string, kind: Account['kind'], openingBalance = 0, archived = false): Account =>
  ({ id, name: id, icon: '', color: '', kind, openingBalance, order: 0, archived });
let n = 0;
const tx = (t: Partial<Transaction>): Transaction =>
  ({ id: String(n++), type: 'expense', amount: 100, datetime: at(12, 1), note: '', createdAt: 0, updatedAt: 0, ...t });

const bank = account('bank', 'asset', 1000);
const loan = account('loan', 'liability', 5000);
const txs = [
  tx({ type: 'income', amount: 500, paymentAccountId: 'bank', datetime: at(10, 5) }),
  tx({ amount: 200, paymentAccountId: 'bank', datetime: at(11, 3) }),
  tx({ type: 'debt_payment', amount: 300, principalAmount: 250, interestAmount: 50, accountId: 'loan', paymentAccountId: 'bank', datetime: at(12, 2) }),
  tx({ amount: 100, paymentAccountId: 'bank', datetime: at(12, 2, 18) }),
];

describe('accountMonths', () => {
  it('gives the balance left after each entry, newest first', () => {
    const months = accountMonths(bank, txs);
    const entries = months.flatMap((m) => m.days.flatMap((d) => d.items));
    expect(entries.map((e) => e.after)).toEqual([900, 1000, 1300, 1500]);
    expect(entries[0].after).toBe(accountBalance(bank, txs));
    expect(entries.at(-1)!.after - entries.at(-1)!.effect).toBe(bank.openingBalance);
  });

  it('totals each month and groups its days', () => {
    const months = accountMonths(bank, txs);
    expect(months.map(({ up, down }) => [up, down])).toEqual([[0, 400], [0, 200], [500, 0]]);
    expect(months[0].days).toHaveLength(1);
    expect(months[0].days[0].net).toBe(-400);
  });

  it('counts only the principal on a debt', () => {
    expect(accountMonths(loan, [txs[2]])[0].days[0].items[0]).toMatchObject({ effect: -250, after: 4750 });
  });
});

describe('netWorthTrend', () => {
  it('is assets minus debts at each month end, from the first month with entries', () => {
    expect(netWorthTrend([bank, loan], txs, at(12, 22))).toEqual([
      { month: at(10, 1, 0), value: 1500 - 5000 },
      { month: at(11, 1, 0), value: 1300 - 5000 },
      { month: at(12, 1, 0), value: 900 - 4750 },
    ]);
  });

  it('ends on the total shown today: later-dated entries count, archived accounts do not', () => {
    const future = tx({ amount: 100, paymentAccountId: 'bank', datetime: new Date(2027, 1, 1).getTime() });
    const trend = netWorthTrend([bank, account('old', 'asset', 9999, true)], [...txs, future], at(12, 22));
    expect(trend.at(-1)!.value).toBe(800);
  });

  it('is empty without entries', () => expect(netWorthTrend([bank], [], at(12, 22))).toEqual([]));
});

describe('category trend', () => {
  it('ends at the month opened, but never after this month', () => {
    expect(categoryTrendRange(at(11, 1, 0), at(12, 22))).toEqual({ from: at(5, 1, 0), to: at(11, 1, 0) });
    expect(categoryTrendRange(new Date(2027, 0, 1).getTime(), at(10, 7))).toEqual({ from: at(5, 1, 0), to: at(11, 1, 0) });
  });

  it('keeps empty months and leaves out what History leaves out', () => {
    const list = [
      tx({ amount: 700, datetime: at(10, 9) }),
      tx({ amount: 50, datetime: at(12, 9) }),
      tx({ amount: 900, notExpense: true, datetime: at(12, 9) }),
      txs[2],
    ];
    expect(categoryTrend(list, at(10, 1, 0), new Date(2027, 0, 1).getTime()).map((p) => p.value)).toEqual([700, 0, 100]);
  });
});
