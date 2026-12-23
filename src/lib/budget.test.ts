import { describe, expect, it } from 'vitest';
import type { RecurringRule } from '../db/types';
import { budgetStatus, pendingRecurring } from './budget';
import { monthlyTrend, trimEmptyStart } from './trend';

const rule = (over: Partial<RecurringRule> = {}): RecurringRule => ({
  id: 'r', frequency: 'monthly', weekdays: [], active: true,
  startDate: new Date(2026, 0, 25, 0, 0).getTime(), lastRunDate: new Date(2026, 9, 1).getTime(),
  template: { type: 'expense', amount: 50000, categoryId: 'c', note: '' },
  ...over,
});

describe('pendingRecurring', () => {
  const now = new Date(2026, 9, 15, 12).getTime();
  it('counts expenses still due this month', () => {
    expect(pendingRecurring([rule()], now)).toBe(50000);
  });
  it('skips ones already past, paused, or income', () => {
    expect(pendingRecurring([rule({ startDate: new Date(2026, 0, 5).getTime() })], now)).toBe(0);
    expect(pendingRecurring([rule({ active: false })], now)).toBe(0);
    expect(pendingRecurring([rule({ template: { type: 'income', amount: 1, categoryId: 'c', note: '' } })], now)).toBe(0);
  });
  it('counts every daily repeat left', () => {
    const daily = rule({ frequency: 'daily', startDate: new Date(2026, 0, 1, 8).getTime() });
    expect(pendingRecurring([daily], now)).toBe(16 * 50000); // 16th..31st at 08:00
  });
  it('reserves only recurring debt interest, not principal', () => {
    const debtRule = rule({
      template: { type: 'debt_payment', amount: 50_000, principalAmount: 45_000, interestAmount: 5_000, accountId: 'loan', note: '' },
    });
    expect(pendingRecurring([debtRule], now)).toBe(5_000);
  });
});

describe('budgetStatus', () => {
  const now = new Date(2026, 9, 22, 9).getTime(); // 10 days left incl. today
  it('safe = left − pending, spread per day', () => {
    const s = budgetStatus(1_000_000, 400_000, 100_000, now);
    expect(s).toMatchObject({ left: 600_000, safe: 500_000, perDay: 50_000, over: false, progress: 0.4 });
  });
  it('over budget never goes negative on safe', () => {
    const s = budgetStatus(100_000, 150_000, 0, now);
    expect(s).toMatchObject({ left: -50_000, safe: 0, perDay: 0, over: true, progress: 1 });
  });
});

describe('trimEmptyStart', () => {
  const m = (month: number, income: number) => ({ month, income, expense: 0, net: income });
  it('drops only the empty months before the first entry, keeping at least three', () => {
    expect(trimEmptyStart([m(1, 0), m(2, 0), m(3, 5), m(4, 0), m(5, 5)]).map((x) => x.month)).toEqual([3, 4, 5]);
    expect(trimEmptyStart([m(1, 5), m(2, 0), m(3, 0), m(4, 1)])).toHaveLength(4);
    expect(trimEmptyStart([m(1, 0), m(2, 0), m(3, 0), m(4, 1)]).map((x) => x.month)).toEqual([2, 3, 4]);
    expect(trimEmptyStart([m(1, 0), m(2, 0), m(3, 0), m(4, 0)])).toHaveLength(3);
  });
});

describe('monthlyTrend', () => {
  it('groups by month, oldest first, with every expense counted', () => {
    const now = new Date(2026, 9, 15).getTime();
    const t = monthlyTrend([
      { type: 'income', amount: 100, datetime: new Date(2026, 9, 2).getTime() },
      { type: 'debt_payment', amount: 500, interestAmount: 50, datetime: new Date(2026, 9, 4).getTime() },
      { type: 'expense', amount: 30, datetime: new Date(2026, 8, 30).getTime() },
      { type: 'expense', amount: 999, notExpense: true, datetime: new Date(2026, 9, 3).getTime() },
      { type: 'income', amount: 7, datetime: new Date(2026, 5, 1).getTime() },
    ], now, 3);
    expect(t.map((m) => [new Date(m.month).getMonth(), m.income, m.expense, m.net])).toEqual([[7, 0, 0, 0], [8, 0, 30, -30], [9, 100, 50, -949]]);
  });
});
