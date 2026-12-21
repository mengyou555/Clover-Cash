import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Satang, TimedGoal, TimedGoalKind } from './types';

export function startOfWeek(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function weeklyGoalId(now = Date.now()): string {
  return `weekly-${startOfWeek(now)}`;
}

/** This week's goal: its own row, or else the latest earlier week's amount carried on (without its reset). */
export async function currentWeeklyGoal(now = Date.now()): Promise<TimedGoal | undefined> {
  const id = weeklyGoalId(now);
  const own = await db.timedGoals.get(id);
  if (own) return own;
  const earlier = await earlierWeeks(id).last();
  if (!earlier?.targetAmount) return undefined;
  const startDate = startOfWeek(now);
  return { id, kind: 'weekly', targetAmount: earlier.targetAmount, startDate, endDate: startDate + 7 * 86_400_000 - 1 };
}

const earlierWeeks = (id: string) => db.timedGoals.where('id').between('weekly-', id, true, false);

/** Saves a goal; a weekly one is carried on by later weeks until it is changed. 0 turns it off. */
export async function setTimedGoal(
  kind: TimedGoalKind,
  targetAmount: Satang,
  startDate: number,
  endDate: number,
): Promise<void> {
  if (!Number.isInteger(targetAmount) || targetAmount < 0) throw new Error('goal must be a non-negative integer');
  if (!Number.isInteger(startDate) || !Number.isInteger(endDate) || endDate < startDate) {
    throw new Error('invalid goal date range');
  }
  const id = kind === 'weekly' ? weeklyGoalId(startDate) : 'custom';
  await db.transaction('rw', db.timedGoals, async () => {
    // Off is stored as 0 when an earlier week has a goal, or that one would carry on.
    if (targetAmount === 0 && !(kind === 'weekly' && (await earlierWeeks(id).count()))) await db.timedGoals.delete(id);
    else {
      // Changing a weekly amount keeps an earlier reset.
      const resetAt = kind === 'weekly' ? (await db.timedGoals.get(id))?.resetAt : undefined;
      await db.timedGoals.put({ id, kind, targetAmount, startDate, endDate, ...(resetAt !== undefined && { resetAt }) });
    }
  });
}

/** Counts this week's goal from `resetAt` on; undefined counts the whole week again. */
export async function resetWeeklyGoal(resetAt: number | undefined, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.timedGoals, async () => {
    const goal = await currentWeeklyGoal(now);
    if (!goal) return;
    await db.timedGoals.put(goal);
    await db.timedGoals.update(goal.id, { resetAt });
  });
}

/**
 * The dates of a deadline goal started over: from this very moment, so everything already recorded is
 * left out and progress is back to 0, for as many calendar days as before (today is the first one).
 */
export function restartedPeriod(startDate: number, endDate: number, now = Date.now()): { startDate: number; endDate: number } {
  const from = new Date(startDate);
  const to = new Date(endDate);
  const days = Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86_400_000);
  const end = new Date(now);
  end.setDate(end.getDate() + Math.max(0, days));
  return { startDate: now, endDate: end.setHours(23, 59, 59, 999) };
}

export function useTimedGoal(kind: TimedGoalKind, now: number): TimedGoal | undefined {
  const id = kind === 'weekly' ? weeklyGoalId(now) : 'custom';
  return useLiveQuery(() => (kind === 'weekly' ? currentWeeklyGoal(now) : db.timedGoals.get(id)), [id]);
}
