import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { monthlyGoalId, type MonthlyGoal, type Satang } from './types';

/** This month's goal: its own row, or else the latest earlier month's amount carried on (without its reset). */
export async function currentMonthlyGoal(now = Date.now()): Promise<MonthlyGoal | undefined> {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const id = monthlyGoalId(year, month);
  const own = await db.monthlyGoals.get(id);
  if (own) return own;
  const earlier = await db.monthlyGoals.where('id').below(id).last();
  return earlier?.targetAmount ? { id, year, month, targetAmount: earlier.targetAmount } : undefined;
}

/** Sets this month's goal, which later months carry on until it is changed. 0 turns it off. */
export async function setMonthlyGoal(targetAmount: Satang, now = Date.now()): Promise<void> {
  if (!Number.isInteger(targetAmount) || targetAmount < 0) throw new Error('monthly goal must be a non-negative integer');
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const id = monthlyGoalId(year, month);
  await db.transaction('rw', db.monthlyGoals, async () => {
    // Off is stored as 0 when an earlier month has a goal, or that one would carry on.
    if (targetAmount === 0 && !(await db.monthlyGoals.where('id').below(id).count())) await db.monthlyGoals.delete(id);
    else {
      // Changing the amount keeps an earlier reset.
      const resetAt = (await db.monthlyGoals.get(id))?.resetAt;
      await db.monthlyGoals.put({ id, year, month, targetAmount, ...(resetAt !== undefined && { resetAt }) });
    }
  });
}

/** Counts this month's goal from `resetAt` on; undefined counts the whole month again. */
export async function resetMonthlyGoal(resetAt: number | undefined, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.monthlyGoals, async () => {
    const goal = await currentMonthlyGoal(now);
    if (!goal) return;
    await db.monthlyGoals.put(goal);
    await db.monthlyGoals.update(goal.id, { resetAt });
  });
}

/** The goal that applied in each month, for charts; undefined where there was none. */
export function goalsForMonths(months: readonly number[]): Promise<(Satang | undefined)[]> {
  return Promise.all(months.map(async (month) => (await currentMonthlyGoal(month))?.targetAmount || undefined));
}

export function useMonthlyGoalRow(now: number): MonthlyGoal | undefined {
  const date = new Date(now);
  const id = monthlyGoalId(date.getFullYear(), date.getMonth() + 1);
  return useLiveQuery(() => currentMonthlyGoal(now), [id]);
}

export const useMonthlyGoal = (now: number): Satang => useMonthlyGoalRow(now)?.targetAmount ?? 0;
