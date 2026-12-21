import { describe, expect, it } from 'vitest';
import { change, compareMonths, comparisonRanges } from './compare';

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime();
const tx = (amount: number, datetime: number, categoryId = 'food', more = {}) => ({ type: 'expense' as const, amount, datetime, categoryId, ...more });

describe('comparisonRanges', () => {
  it('compares a running month with the same days of the month before', () => {
    expect(comparisonRanges(at(2026, 12, 5), at(2026, 12, 22, 6))).toEqual({
      current: { from: at(2026, 12, 1), to: at(2026, 12, 23) }, previous: { from: at(2026, 11, 1), to: at(2026, 11, 23) }, partial: true,
    });
  });
  it('stops at the end of a shorter month before', () => {
    expect(comparisonRanges(at(2027, 3, 1), at(2027, 3, 30, 6)).previous).toEqual({ from: at(2027, 2, 1), to: at(2027, 3, 1) });
  });
  it('compares whole months once the month is over, on its last day, and across a new year', () => {
    const whole = { current: { from: at(2026, 11, 1), to: at(2026, 12, 1) }, previous: { from: at(2026, 10, 1), to: at(2026, 11, 1) }, partial: false };
    expect(comparisonRanges(at(2026, 11, 9), at(2026, 12, 22))).toEqual(whole);
    expect(comparisonRanges(at(2026, 11, 9), at(2026, 11, 30, 20))).toEqual(whole);
    expect(comparisonRanges(at(2027, 1, 9), at(2027, 1, 9)).previous).toEqual({ from: at(2026, 12, 1), to: at(2026, 12, 10) });
  });
});

it('gives no percentage when there was nothing before, and a sensible one from a loss', () => {
  expect(change(500, 0)).toEqual({ now: 500, before: 0, diff: 500 });
  expect(change(50, -100)).toMatchObject({ diff: 150, pct: 150 });
});

it('compares totals and categories, which add up, biggest change first', () => {
  const r = comparisonRanges(at(2026, 12, 1), at(2026, 12, 22));
  const c = compareMonths([
    tx(300, at(2026, 11, 10)), tx(900, at(2026, 11, 25)), // the 25th is outside the compared days
    tx(500, at(2026, 11, 3), 'shop'), tx(100, at(2026, 11, 4), 'fuel'),
    tx(400, at(2026, 12, 2)), tx(100, at(2026, 12, 3), 'fuel'), tx(90, at(2026, 12, 4), 'credit', { notExpense: true }),
    { type: 'debt_payment', amount: 1000, interestAmount: 50, categoryId: 'interest', datetime: at(2026, 12, 5) },
    { type: 'income', amount: 2000, categoryId: 'ride', datetime: at(2026, 12, 6) },
    { type: 'transfer', amount: 700, datetime: at(2026, 12, 6) },
  ], r);
  expect(c.expense).toEqual({ now: 550, before: 900, diff: -350, pct: -39 });
  expect(c.hidden).toMatchObject({ now: 90, before: 0 });
  expect(c.net).toMatchObject({ now: 1360, before: -900 });
  expect(c.categories.map((x) => [x.categoryId, x.diff])).toEqual([['shop', -500], ['food', 100], ['interest', 50], ['fuel', 0]]);
  expect(c.categories.reduce((a, x) => a + x.diff, 0)).toBe(c.expense.diff);
});
