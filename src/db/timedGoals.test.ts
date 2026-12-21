import { beforeEach, expect, it } from 'vitest';
import { db } from './db';
import { recalculateAll } from './queries';
import { createBackup, parseBackup, restoreBackup, serializeBackup } from './backup';
import { resetMonthlyGoal, setMonthlyGoal } from './monthlyGoals';
import { resetWeeklyGoal, restartedPeriod, setTimedGoal } from './timedGoals';
import { addTransaction } from './transactions';

const at = (month: number, day: number, h = 0, m = 0) => new Date(2026, month - 1, day, h, m).getTime();
const endOf = (month: number, day: number) => new Date(2026, month - 1, day, 23, 59, 59, 999).getTime();

beforeEach(async () => {
  await db.delete();
  await db.open();
});

it('restarts now for the same number of days, also from an earlier restart and for one day', () => {
  expect(restartedPeriod(at(12, 21), endOf(12, 29), at(12, 22, 5, 40))).toEqual({ startDate: at(12, 22, 5, 40), endDate: endOf(12, 30) });
  expect(restartedPeriod(at(12, 22, 5, 40), endOf(12, 30), at(12, 24, 23, 0))).toEqual({ startDate: at(12, 24, 23, 0), endDate: new Date(2027, 0, 1, 23, 59, 59, 999).getTime() });
  expect(restartedPeriod(at(12, 1), endOf(12, 1), at(12, 22, 8))).toEqual({ startDate: at(12, 22, 8), endDate: endOf(12, 22) });
});

it('counts only what comes after the reset, and leaves entries and today alone', async () => {
  const cat = (kind: string) => db.categories.toArray().then((c) => c.find((x) => x.kind === kind)!.id);
  await setTimedGoal('custom', 1_000_000, at(12, 21), endOf(12, 29));
  await addTransaction({ type: 'expense', amount: 60_000, categoryId: await cat('expense'), datetime: at(12, 22, 5, 0), note: '' });
  expect((await recalculateAll(at(12, 22, 5, 40))).timedNet).toBe(-60_000);

  const next = restartedPeriod(at(12, 21), endOf(12, 29), at(12, 22, 5, 40));
  await setTimedGoal('custom', 1_000_000, next.startDate, next.endDate);
  const after = await recalculateAll(at(12, 22, 5, 40));
  expect([after.timedNet, after.timedGoal, after.today.net, await db.transactions.count()]).toEqual([0, 1_000_000, -60_000, 1]);

  await addTransaction({ type: 'income', amount: 5_000, categoryId: await cat('income'), datetime: at(12, 22, 6, 0), note: '' });
  expect((await recalculateAll(at(12, 22, 6, 1))).timedNet).toBe(5_000);
});

it('resets the week and the month separately, keeps the reset when the amount changes, and undoes it', async () => {
  const now = at(12, 22, 5, 40);
  const later = at(12, 22, 6, 1);
  const cat = (kind: string) => db.categories.toArray().then((c) => c.find((x) => x.kind === kind)!.id);
  await setMonthlyGoal(500_000, now);
  await setTimedGoal('weekly', 300_000, at(12, 21), endOf(12, 27));
  await addTransaction({ type: 'expense', amount: 60_000, categoryId: await cat('expense'), datetime: at(12, 22, 5, 0), note: '' });
  await addTransaction({ type: 'income', amount: 5_000, categoryId: await cat('income'), datetime: at(12, 22, 6, 0), note: '' });
  expect(await recalculateAll(later)).toMatchObject({ weeklyNet: -55_000, monthlyNet: -55_000 });

  await resetWeeklyGoal(now, now);
  expect(await recalculateAll(later)).toMatchObject({ weeklyNet: 5_000, monthlyNet: -55_000 });
  await resetMonthlyGoal(now, now);
  await setMonthlyGoal(400_000, now);
  await setTimedGoal('weekly', 200_000, at(12, 21), endOf(12, 27));
  expect(await recalculateAll(later)).toMatchObject({
    weeklyNet: 5_000, weeklyGoal: 200_000, monthlyNet: 5_000, monthlyGoal: 400_000, month: { net: -55_000 },
    // ฿3,950 left over the 10 days from the 22nd, in whole baht.
    dynamicDailyTarget: 39_500,
  });

  await resetWeeklyGoal(undefined, now);
  await resetMonthlyGoal(undefined, now);
  expect(await recalculateAll(later)).toMatchObject({ weeklyNet: -55_000, monthlyNet: -55_000, weeklyGoal: 200_000, monthlyGoal: 400_000 });
});

it('does not carry a reset into the next week or month', async () => {
  const now = at(12, 22, 5, 40);
  await setMonthlyGoal(500_000, now);
  await resetMonthlyGoal(now, now);
  const nextMonth = new Date(2027, 0, 5, 9).getTime();
  await setMonthlyGoal(500_000, nextMonth);
  expect((await recalculateAll(nextMonth)).monthlyResetAt).toBeUndefined();
});

it('keeps a reset through backup and restore', async () => {
  const now = at(12, 22, 5, 40);
  await setMonthlyGoal(500_000, now);
  await resetMonthlyGoal(now, now);
  const file = serializeBackup(await createBackup());
  await db.monthlyGoals.clear();
  await restoreBackup(parseBackup(file));
  expect((await db.monthlyGoals.toArray())[0].resetAt).toBe(now);
});
