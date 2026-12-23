import { describe, expect, it } from 'vitest';
import { breakdown, chartSlots, donutSegments, FOLDED_ID, formatPct, periodRange, shiftAnchor } from './stats';

describe('breakdown', () => {
  it('sums per category, sorts largest first', () => {
    const { total, rows } = breakdown([
      { categoryId: 'fuel', amount: 100 },
      { categoryId: 'food', amount: 300 },
      { categoryId: 'fuel', amount: 100 },
    ]);
    expect(total).toBe(500);
    expect(rows).toEqual([
      { categoryId: 'food', amount: 300, pct: 60 },
      { categoryId: 'fuel', amount: 200, pct: 40 },
    ]);
  });

  it('splits a customer income total into customer earnings and tips without changing the total', () => {
    const { total, rows } = breakdown([
      { categoryId: 'customer', amount: 10_000, tipAmount: 700 },
    ], 'tips');
    expect(total).toBe(10_000);
    expect(rows).toEqual([
      { categoryId: 'customer', amount: 9_300, pct: 93 },
      { categoryId: 'tips', amount: 700, pct: 7 },
    ]);
  });

  it('puts debt-payment interest, not principal, in the expense breakdown', () => {
    const result = breakdown([
      { type: 'debt_payment', categoryId: 'interest', amount: 30_000, interestAmount: 5_000 },
    ]);
    expect(result.total).toBe(5_000);
    expect(result.rows).toEqual([{ categoryId: 'interest', amount: 5_000, pct: 100 }]);
  });

  it('percentages always total exactly 100', () => {
    const { rows } = breakdown([
      { categoryId: 'a', amount: 1 },
      { categoryId: 'b', amount: 1 },
      { categoryId: 'c', amount: 1 },
    ]);
    expect(rows.map((r) => r.pct).sort()).toEqual([33.3, 33.3, 33.4]);
    expect(rows.reduce((s, r) => s + r.pct * 10, 0)).toBe(1000);
  });

  it('handles empty input', () => {
    expect(breakdown([])).toEqual({ total: 0, rows: [] });
  });
});

describe('formatPct', () => {
  it('drops a trailing .0', () => {
    expect(formatPct(20)).toBe('20%');
    expect(formatPct(4.7)).toBe('4.7%');
  });
});

describe('donutSegments', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => ({ categoryId: id, amount: 70 - i * 10, pct: 0 }));
  rows.forEach((r, i) => (r.pct = [25, 21.4, 17.9, 14.3, 10.7, 7.1, 3.6][i]));
  const order = (id: string) => ({ a: 4, b: 0, c: 1, d: 2, e: 3, f: 5, g: 6 })[id] ?? 99;

  it('keeps 5 largest in fixed category order and folds the rest last', () => {
    const segs = donutSegments(rows, order);
    expect(segs.map((s) => s.id)).toEqual(['b', 'c', 'd', 'e', 'a', FOLDED_ID]);
    expect(segs.at(-1)).toMatchObject({ amount: 30, pct: 10.7 });
  });

  it('does not fold when 6 or fewer', () => {
    expect(donutSegments(rows.slice(0, 6), order)).toHaveLength(6);
  });
});

describe('chartSlots', () => {
  it('never gives two categories in one chart the same colour', () => {
    const slots = chartSlots([{ id: 'ninth', order: 8 }, { id: 'first', order: 0 }, { id: 'second', order: 1 }], 8);
    expect(Object.fromEntries(slots)).toEqual({ first: 0, second: 1, ninth: 2 });
  });
  it('wraps past the last slot and copes with more categories than colours', () => {
    expect(chartSlots([{ id: 'a', order: 7 }, { id: 'b', order: 15 }], 8).get('b')).toBe(0);
    expect(chartSlots([0, 1, 2].map((order) => ({ id: String(order), order })), 2).size).toBe(3);
  });
});

describe('periods', () => {
  const oct7 = new Date(2026, 9, 7, 14, 35).getTime();
  it('computes ranges', () => {
    expect(periodRange('day', oct7)).toEqual({ from: new Date(2026, 9, 7).getTime(), to: new Date(2026, 9, 8).getTime() });
    expect(periodRange('month', oct7).from).toBe(new Date(2026, 9, 1).getTime());
    expect(periodRange('year', oct7)).toEqual({ from: new Date(2026, 0, 1).getTime(), to: new Date(2027, 0, 1).getTime() });
  });
  it('covers Monday to Sunday for a week', () => {
    const week = { from: new Date(2026, 11, 21).getTime(), to: new Date(2026, 11, 28).getTime() };
    expect(periodRange('week', new Date(2026, 11, 21).getTime())).toEqual(week);
    expect(periodRange('week', new Date(2026, 11, 27, 23, 59).getTime())).toEqual(week);
    expect(shiftAnchor('week', new Date(2026, 0, 1).getTime(), -1)).toBe(new Date(2025, 11, 22).getTime());
  });
  it('shifts across boundaries', () => {
    expect(shiftAnchor('day', new Date(2026, 0, 1).getTime(), -1)).toBe(new Date(2025, 11, 31).getTime());
    expect(shiftAnchor('month', new Date(2026, 0, 31).getTime(), 1)).toBe(new Date(2026, 1, 1).getTime());
    expect(shiftAnchor('year', oct7, -1)).toBe(new Date(2025, 0, 1).getTime());
  });
});
