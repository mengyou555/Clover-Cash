import { useLiveQuery } from 'dexie-react-hooks';
import { startOfMonth } from '../lib/datetime';
import { limitStatuses, type LimitStatus } from '../lib/limits';
import { db } from './db';
import type { Satang } from './types';

/** Sets how much may be spent in an expense category each calendar month; 0 removes the limit. */
export async function setCategoryLimit(categoryId: string, limit: Satang): Promise<void> {
  if (!Number.isInteger(limit) || limit < 0) throw new Error('limit must be a non-negative integer');
  await db.categories.update(categoryId, { monthlyLimit: limit || undefined });
}

export async function readLimits(now = Date.now()): Promise<LimitStatus[]> {
  const from = startOfMonth(now);
  const to = startOfMonth(now, 1);
  const [categories, txs] = await Promise.all([
    db.categories.toArray(),
    db.transactions.where('datetime').between(from, to, true, false).toArray(),
  ]);
  return limitStatuses(new Map(categories.map((c) => [c.id, c])), txs, now);
}

/** Live spending limits for this month. `dayStart` moves the month and the days left on at midnight. */
export const useLimits = (dayStart: number) => useLiveQuery(() => readLimits(), [dayStart]);
