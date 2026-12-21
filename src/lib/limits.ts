import type { Category, Satang, Transaction } from '../db/types';
import { budgetStatus } from './budget';
import { categoryFamilyIds } from './categories';

/** `near` from 80% of the limit on; spending exactly the limit is still within it. */
export type LimitLevel = 'ok' | 'near' | 'over';
export const NEAR_LIMIT = 0.8;

export interface LimitStatus {
  category: Category;
  limit: Satang;
  spent: Satang;
  /** limit − spent; negative once over. */
  left: Satang;
  /** What is left spread over the days left this month (today included), in whole baht. */
  perDay: Satang;
  /** Whole percent; 100 or more only once the limit is really used up. */
  percent: number;
  /** Bar length in [0, 1]. */
  progress: number;
  level: LimitLevel;
}

type Spending = Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'interestAmount'>;

/**
 * What was spent in a category and its subcategories. Everything paid counts, also in categories
 * hidden from Stats (credit top-ups): a limit is about the money going out.
 */
export function spentIn(categoryId: string, txs: readonly Spending[], categories: ReadonlyMap<string, Category>): Satang {
  const ids = new Set(categoryFamilyIds(categoryId, categories));
  let sum = 0;
  for (const t of txs) {
    if (!t.categoryId || !ids.has(t.categoryId)) continue;
    if (t.type === 'expense') sum += t.amount;
    else if (t.type === 'debt_payment') sum += t.interestAmount ?? 0;
  }
  return sum;
}

export const hasLimit = (c: Category) => c.kind === 'expense' && !c.archived && !c.system && (c.monthlyLimit ?? 0) > 0;

/** Every category with a limit, the fullest first. `txs` are this month's entries. */
export function limitStatuses(categories: ReadonlyMap<string, Category>, txs: readonly Spending[], now: number): LimitStatus[] {
  return [...categories.values()].filter(hasLimit).map((category): LimitStatus => {
    const limit = category.monthlyLimit!;
    const spent = spentIn(category.id, txs, categories);
    const { left, perDay, progress, over } = budgetStatus(limit, spent, 0, now);
    return {
      category, limit, spent, left, progress,
      perDay: Math.floor(perDay / 100) * 100,
      percent: over ? Math.max(101, Math.round((spent / limit) * 100)) : Math.floor((spent / limit) * 100),
      level: over ? 'over' : spent >= limit * NEAR_LIMIT ? 'near' : 'ok',
    };
  }).sort((a, b) => b.spent / b.limit - a.spent / a.limit || a.category.order - b.category.order);
}

const RANK: Record<LimitLevel, number> = { ok: 0, near: 1, over: 2 };

/** The limit that new spending just pushed to a worse level, the worst first; changing a limit itself doesn't count. */
export function newlyReached(before: readonly LimitStatus[], after: readonly LimitStatus[]): LimitStatus | undefined {
  return after
    .filter((a) => {
      const b = before.find((x) => x.category.id === a.category.id);
      return b && b.limit === a.limit && a.spent > b.spent && RANK[a.level] > RANK[b.level];
    })
    .sort((a, b) => RANK[b.level] - RANK[a.level])[0];
}
