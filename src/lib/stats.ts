import type { Satang, Transaction } from '../db/types';
import { startOfDay, startOfMonth } from './datetime';

export type Period = 'day' | 'week' | 'month' | 'year';

/** [from, to) for the period containing `anchor`. */
export function periodRange(period: Period, anchor: number): { from: number; to: number } {
  const d = new Date(anchor);
  switch (period) {
    case 'day': {
      const from = startOfDay(anchor);
      return { from, to: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() };
    }
    case 'week': {
      // Monday to Sunday, like the weekly goal.
      const monday = d.getDate() - ((d.getDay() + 6) % 7);
      return {
        from: new Date(d.getFullYear(), d.getMonth(), monday).getTime(),
        to: new Date(d.getFullYear(), d.getMonth(), monday + 7).getTime(),
      };
    }
    case 'month':
      return { from: startOfMonth(anchor), to: startOfMonth(anchor, 1) };
    case 'year':
      return { from: new Date(d.getFullYear(), 0, 1).getTime(), to: new Date(d.getFullYear() + 1, 0, 1).getTime() };
  }
}

/** Moves the anchor by `delta` days / weeks / months / years (DST-safe via calendar arithmetic). */
export function shiftAnchor(period: Period, anchor: number, delta: number): number {
  const d = new Date(periodRange(period, anchor).from);
  if (period === 'day') d.setDate(d.getDate() + delta);
  else if (period === 'week') d.setDate(d.getDate() + delta * 7);
  else if (period === 'month') d.setMonth(d.getMonth() + delta);
  else d.setFullYear(d.getFullYear() + delta);
  return d.getTime();
}

export interface BreakdownRow {
  categoryId: string;
  amount: Satang;
  /** One decimal place; all rows sum to exactly 100. */
  pct: number;
}

/**
 * Totals per category, largest first. Percentages use the largest-remainder method so the
 * list always adds up to 100.0% (naive rounding can show 99.9% or 100.1%).
 */
export function breakdown(
  txs: (Pick<Transaction, 'categoryId' | 'amount' | 'notExpense' | 'tipAmount'>
    & Partial<Pick<Transaction, 'type' | 'interestAmount'>>)[],
  tipCategoryId?: string,
): { total: Satang; rows: BreakdownRow[] } {
  const sums = new Map<string, Satang>();
  for (const t of txs) {
    // Expenses hidden from the stats (credit top-ups, change given back) still count toward profit elsewhere.
    if (t.categoryId && !t.notExpense) {
      const amount = t.type === 'debt_payment' ? t.interestAmount ?? 0 : t.amount;
      const tip = tipCategoryId ? (t.tipAmount ?? 0) : 0;
      const categoryAmount = amount - tip;
      if (categoryAmount > 0) sums.set(t.categoryId, (sums.get(t.categoryId) ?? 0) + categoryAmount);
      if (tip > 0 && tipCategoryId) sums.set(tipCategoryId, (sums.get(tipCategoryId) ?? 0) + tip);
    }
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  if (total === 0) return { total, rows: [] };

  const rows = [...sums].map(([categoryId, amount]) => {
    const exact = (amount * 1000) / total; // in tenths of a percent
    return { categoryId, amount, tenths: Math.floor(exact), rem: exact - Math.floor(exact) };
  });
  let left = 1000 - rows.reduce((a, r) => a + r.tenths, 0);
  for (const r of [...rows].sort((a, b) => b.rem - a.rem)) {
    if (left-- <= 0) break;
    r.tenths += 1;
  }
  return {
    total,
    rows: rows
      .map(({ categoryId, amount, tenths }) => ({ categoryId, amount, pct: tenths / 10 }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/** "4.7%", "20%" */
export function formatPct(pct: number): string {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export const FOLDED_ID = '__other__';

export interface DonutSegment {
  id: string;
  amount: Satang;
  pct: number;
}

/**
 * A palette slot for each category shown together. Each takes the slot of its `order`, so its colour stays
 * the same from month to month; when two would share one, the later category takes the next free slot.
 */
export function chartSlots(categories: readonly { id: string; order: number }[], size: number): Map<string, number> {
  const slots = new Map<string, number>();
  const used = new Set<number>();
  for (const { id, order } of [...categories].sort((a, b) => a.order - b.order)) {
    let slot = order % size;
    if (used.size < size) while (used.has(slot)) slot = (slot + 1) % size;
    used.add(slot);
    slots.set(id, slot);
  }
  return slots;
}

/**
 * At most `max` donut segments: the largest `max - 1` categories plus one folded "other".
 * Segments keep each category's fixed position (its `order`) so colours sit next to the same
 * neighbours every time, and the folded segment always goes last.
 */
export function donutSegments(rows: BreakdownRow[], orderOf: (id: string) => number, max = 6): DonutSegment[] {
  const keep = rows.length > max ? rows.slice(0, max - 1) : rows;
  const rest = rows.slice(keep.length);
  const segments: DonutSegment[] = keep
    .map((r) => ({ id: r.categoryId, amount: r.amount, pct: r.pct }))
    .sort((a, b) => orderOf(a.id) - orderOf(b.id));
  if (rest.length) {
    segments.push({
      id: FOLDED_ID,
      amount: rest.reduce((a, r) => a + r.amount, 0),
      pct: Math.round(rest.reduce((a, r) => a + r.pct, 0) * 10) / 10,
    });
  }
  return segments;
}
