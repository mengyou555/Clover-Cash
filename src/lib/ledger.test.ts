import { describe, expect, it } from 'vitest';
import { accountBalance, balanceSummary, gaugePosition, goalProgress, monthlyGoalStatus, groupByDay, signedAmount, summarize } from './ledger';

describe('signedAmount', () => {
  it('signs by type and direction', () => {
    expect(signedAmount({ type: 'income', amount: 100 })).toBe(100);
    expect(signedAmount({ type: 'expense', amount: 100 })).toBe(-100);
    expect(signedAmount({ type: 'liability', amount: 100, direction: 'increase' })).toBe(100);
    expect(signedAmount({ type: 'asset', amount: 100, direction: 'decrease' })).toBe(-100);
  });
});

describe('summarize', () => {
  it('nets income against expense and ignores balance-only entries', () => {
    expect(
      summarize([
        { type: 'income', amount: 160000 },
        { type: 'expense', amount: 35000 },
        { type: 'liability', amount: 200000 },
        { type: 'asset', amount: 5000 },
      ]),
    ).toEqual({ income: 160000, expense: 35000, net: 125000 });
  });

  it('counts only debt-payment interest as an expense', () => {
    expect(summarize([
      { type: 'income', amount: 100_000 },
      { type: 'debt_payment', amount: 30_000, interestAmount: 5_000 },
    ])).toEqual({ income: 100_000, expense: 5_000, net: 95_000 });
  });
});

describe('accountBalance', () => {
  const savings = { id: 's', kind: 'asset' as const, openingBalance: 1000 };
  it('linked expense adds to an asset, linked income withdraws', () => {
    expect(
      accountBalance(savings, [
        { type: 'expense', amount: 500, accountId: 's' },
        { type: 'income', amount: 200, accountId: 's' },
        { type: 'expense', amount: 999, accountId: 'other' },
      ]),
    ).toBe(1300);
  });

  it('a transfer moves money from one account to another without touching profit', () => {
    const cash = { id: 'cash', kind: 'asset' as const, openingBalance: 10000 };
    const bank = { id: 'bank', kind: 'asset' as const, openingBalance: 0 };
    const card = { id: 'card', kind: 'liability' as const, openingBalance: 5000 };
    const txs = [
      { type: 'transfer' as const, amount: 3000, paymentAccountId: 'cash', accountId: 'bank' },
      // Paying the card from the bank: bank down, debt down.
      { type: 'transfer' as const, amount: 1000, paymentAccountId: 'bank', accountId: 'card' },
    ];
    expect(accountBalance(cash, txs)).toBe(7000);
    expect(accountBalance(bank, txs)).toBe(2000);
    expect(accountBalance(card, txs)).toBe(4000);
    expect(summarize(txs)).toEqual({ income: 0, expense: 0, net: 0 });
    expect(signedAmount(txs[0])).toBe(3000);
  });

  it('a transfer out of a liability (cash advance) raises the debt', () => {
    const card = { id: 'card', kind: 'liability' as const, openingBalance: 0 };
    expect(accountBalance(card, [{ type: 'transfer', amount: 2000, paymentAccountId: 'card', accountId: 'cash' }])).toBe(2000);
  });

  it('a debt payment spends the full payment but lowers debt by principal only', () => {
    const cash = { id: 'cash', kind: 'asset' as const, openingBalance: 100_000 };
    const loan = { id: 'loan', kind: 'liability' as const, openingBalance: 200_000 };
    const payment = {
      type: 'debt_payment' as const, amount: 30_000, principalAmount: 25_000, interestAmount: 5_000,
      accountId: 'loan', paymentAccountId: 'cash',
    };
    expect(accountBalance(cash, [payment])).toBe(70_000);
    expect(accountBalance(loan, [payment])).toBe(175_000);
    expect(summarize([payment])).toEqual({ income: 0, expense: 5_000, net: -5_000 });
  });
});

describe('balanceSummary', () => {
  it('totals assets, liabilities and the cash account', () => {
    const accounts = [
      { id: 'cash', kind: 'asset' as const, openingBalance: 100000, archived: false },
      { id: 'save', kind: 'asset' as const, openingBalance: 500000, archived: false },
      { id: 'loan', kind: 'liability' as const, openingBalance: 3000000, archived: false },
      { id: 'old', kind: 'asset' as const, openingBalance: 999, archived: true },
    ];
    const txs = [
      { type: 'expense' as const, amount: 12000, paymentAccountId: 'cash' },
      { type: 'expense' as const, amount: 50000, accountId: 'loan', paymentAccountId: 'cash' },
    ];
    expect(balanceSummary(accounts, txs, 'cash')).toEqual({
      assets: 100000 - 12000 - 50000 + 500000,
      liabilities: 3000000 - 50000,
      cash: 38000,
    });
  });
});

describe('groupByDay', () => {
  it('groups newest-first entries by local day with totals', () => {
    const d = (day: number, h: number) => new Date(2026, 9, day, h).getTime();
    const groups = groupByDay([
      { type: 'income', amount: 1000, datetime: d(7, 18) },
      { type: 'expense', amount: 300, datetime: d(7, 9) },
      { type: 'liability', amount: 5000, datetime: d(7, 8) },
      { type: 'expense', amount: 100, datetime: d(6, 12) },
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].items).toHaveLength(3);
    expect(groups[0].summary).toEqual({ income: 1000, expense: 300, net: 700 });
    expect(groups[1].summary.net).toBe(-100);
  });
});

describe('gaugePosition', () => {
  it('maps net against the goal, with losses on the left', () => {
    expect(gaugePosition(50000, 100000)).toEqual({ value: 1 / 3, scale: 150000 });
    expect(gaugePosition(-25000, 100000).value).toBe(-1 / 6); // morning fuel before the first ride
    expect(gaugePosition(0, 100000).value).toBe(0);
  });
  it('clamps at both ends', () => {
    expect(gaugePosition(250000, 100000).value).toBe(1);
    expect(gaugePosition(-250000, 100000).value).toBe(-1);
  });
  it('rounds 1.5 times the daily target up to the next ฿500 scale', () => {
    expect(gaugePosition(0, 99_100).scale).toBe(150_000);
    expect(gaugePosition(0, 152_600).scale).toBe(250_000);
  });
  it('adapts the scale when no goal is set', () => {
    expect(gaugePosition(-10000, 0).scale).toBe(50000); // ฿500 minimum
    expect(gaugePosition(80000, 0)).toEqual({ value: 0.8, scale: 100000 }); // 125% of ฿800, rounded up to ฿100
  });
});

describe('monthlyGoalStatus', () => {
  const oct7 = new Date(2026, 9, 7, 15).getTime(); // October has 31 days → 25 days left incl. today

  it('computes progress, remaining and the daily pace needed', () => {
    const s = monthlyGoalStatus(500000, 2000000, oct7); // ฿5,000 of ฿20,000
    expect(s).toMatchObject({ progress: 0.25, remaining: 1500000, daysLeft: 25, reached: false });
    expect(s.perDay).toBe(60000); // ฿15,000 / 25 days = ฿600/day
  });

  it('rounds the daily pace up to whole baht', () => {
    expect(monthlyGoalStatus(0, 1000000, oct7).perDay).toBe(40000); // ฿10,000 / 25 = ฿400 exactly
    expect(monthlyGoalStatus(0, 1000100, oct7).perDay).toBe(40100); // ฿400.04 → ฿401
  });

  it('counts a loss as zero progress but adds it to what is still needed', () => {
    const s = monthlyGoalStatus(-50000, 1000000, oct7);
    expect(s.progress).toBe(0);
    expect(s.remaining).toBe(1050000);
  });

  it('on the last day all of the remainder is needed today', () => {
    expect(monthlyGoalStatus(0, 300000, new Date(2026, 9, 31).getTime())).toMatchObject({ daysLeft: 1, perDay: 300000 });
  });

  it('reached', () => {
    expect(monthlyGoalStatus(2100000, 2000000, oct7)).toMatchObject({ progress: 1, remaining: 0, perDay: 0, reached: true });
  });
});

describe('goalProgress', () => {
  it('clamps to [0, 1]', () => {
    expect(goalProgress(50000, 100000)).toBe(0.5);
    expect(goalProgress(150000, 100000)).toBe(1);
    expect(goalProgress(-2000, 100000)).toBe(0);
    expect(goalProgress(50000, 0)).toBe(0);
  });
});

describe('expenses hidden from stats (credit top-ups)', () => {
  it('still count toward profit, but stay out of the stats breakdown', async () => {
    const { breakdown } = await import('./stats');
    const txs = [
      { type: 'expense' as const, amount: 100, categoryId: 'food' },
      { type: 'expense' as const, amount: 500, categoryId: 'topup', notExpense: true },
      { type: 'income' as const, amount: 300, categoryId: 'pay' },
    ];
    expect(summarize(txs)).toEqual({ income: 300, expense: 100, net: -300 });
    expect(breakdown(txs.filter((t) => t.type === 'expense')).total).toBe(100);
  });
});
