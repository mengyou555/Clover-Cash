import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { resetMonthlyGoal, setMonthlyGoal, goalsForMonths } from './monthlyGoals';
import { resetWeeklyGoal, setTimedGoal, startOfWeek } from './timedGoals';
import { recalculateAll } from './queries';
import { addTransaction, deleteTransaction, updateTransaction } from './transactions';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('monthly goals', () => {
  it('stores weekly and custom date-range goals and calculates their net', async () => {
    const now = new Date(2026, 9, 7, 12).getTime();
    const weekStart = startOfWeek(now);
    await setTimedGoal('weekly', 500_000, weekStart, weekStart + 7 * 86_400_000 - 1);
    await setTimedGoal('custom', 800_000, weekStart, weekStart + 13 * 86_400_000);

    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    const ride = (await db.categories.toArray()).find((category) => category.kind === 'income')!;
    await addTransaction({ type: 'income', amount: 200_000, categoryId: ride.id, paymentAccountId: cashId, datetime: now, note: '' });

    const calculation = await recalculateAll(now);
    expect(calculation.weeklyGoal).toBe(500_000);
    expect(calculation.weeklyNet).toBe(200_000);
    expect(calculation.timedGoal).toBe(800_000);
    expect(calculation.timedNet).toBe(200_000);
  });

  it('stores each month independently and turns off only the selected month', async () => {
    const october = new Date(2026, 9, 7).getTime();
    const november = new Date(2026, 10, 7).getTime();
    await setMonthlyGoal(3_000_000, october);
    await setMonthlyGoal(4_000_000, november);
    await setMonthlyGoal(0, november);

    expect((await recalculateAll(october)).monthlyGoal).toBe(3_000_000);
    expect((await recalculateAll(november)).monthlyGoal).toBe(0);
    // Off stays off in the months after.
    expect((await recalculateAll(new Date(2026, 11, 7).getTime())).monthlyGoal).toBe(0);
  });

  it('carries weekly and monthly goals on until changed, without the reset', async () => {
    const dec = new Date(2026, 11, 22, 9).getTime();
    const jan = new Date(2027, 0, 5, 9).getTime();
    const week = startOfWeek(dec);
    await setMonthlyGoal(600_000, dec);
    await setTimedGoal('weekly', 500_000, week, week + 7 * 86_400_000 - 1);
    await resetMonthlyGoal(dec, dec);
    await resetWeeklyGoal(dec, dec);
    const next = await recalculateAll(jan);
    expect(next).toMatchObject({ monthlyGoal: 600_000, weeklyGoal: 500_000 });
    expect([next.monthlyResetAt, next.weeklyResetAt]).toEqual([undefined, undefined]);
    // A carried-on goal can be reset too, and changing it leaves the earlier period alone.
    await resetWeeklyGoal(jan, jan);
    await setMonthlyGoal(700_000, jan);
    expect(await recalculateAll(jan)).toMatchObject({ monthlyGoal: 700_000, weeklyGoal: 500_000, weeklyResetAt: jan });
    expect(await recalculateAll(dec)).toMatchObject({ monthlyGoal: 600_000, weeklyResetAt: dec });
    // Turning the weekly goal off lasts.
    const janWeek = startOfWeek(jan);
    await setTimedGoal('weekly', 0, janWeek, janWeek + 7 * 86_400_000 - 1);
    expect((await recalculateAll(jan + 7 * 86_400_000)).weeklyGoal).toBe(0);
  });

  it('recalculates dashboard profit, daily pace, gauge and balances after add, edit and delete', async () => {
    const now = new Date(2026, 9, 7, 12).getTime();
    const beforeToday = new Date(2026, 9, 5, 12).getTime();
    const ride = (await db.categories.toArray()).find((category) => category.kind === 'income')!;
    const fuel = (await db.categories.toArray()).find((category) => category.name === 'น้ำมัน')!;
    const loan = (await db.accounts.where('kind').equals('liability').first())!;
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    await db.accounts.update(cashId, { openingBalance: 100_000 });
    await db.accounts.update(loan.id, { openingBalance: 200_000 });
    await setMonthlyGoal(1_000_000, now);

    await addTransaction({ type: 'income', amount: 200_000, categoryId: ride.id, paymentAccountId: cashId, datetime: beforeToday, note: '' });
    await addTransaction({ type: 'income', amount: 10_000, categoryId: ride.id, paymentAccountId: cashId, datetime: now, note: '' });
    await addTransaction({ type: 'expense', amount: 50_000, categoryId: fuel.id, paymentAccountId: cashId, datetime: beforeToday, note: '' });
    const paymentId = await addTransaction({
      type: 'debt_payment', amount: 20_000, principalAmount: 15_000, interestAmount: 5_000,
      accountId: loan.id, paymentAccountId: cashId, categoryId: fuel.id, datetime: now, note: '',
    });

    const added = await recalculateAll(now);
    expect(added).toMatchObject({
      month: { income: 210_000, expense: 55_000, net: 155_000 },
      today: { income: 10_000, expense: 5_000, net: 5_000 },
      monthlyGoal: 1_000_000,
      goalProgressPercent: 16,
      remainingDays: 25,
      dynamicDailyTarget: 33_800,
      todayNetProfit: 5_000,
      remainingTodayTarget: 28_800,
      gaugeMax: 100_000,
      balances: { cash: 240_000, liabilities: 185_000 },
    });

    await updateTransaction(paymentId, {
      type: 'debt_payment', amount: 20_000, principalAmount: 10_000, interestAmount: 10_000,
      accountId: loan.id, paymentAccountId: cashId, categoryId: fuel.id, datetime: now, note: '',
    });
    const edited = await recalculateAll(now);
    expect(edited.month.net).toBe(150_000);
    expect(edited.today.net).toBe(0);
    expect(edited.balances.liabilities).toBe(190_000);

    await deleteTransaction(paymentId, now);
    const deleted = await recalculateAll(now);
    expect(deleted.month.net).toBe(160_000);
    expect(deleted.today.net).toBe(10_000);
    expect(deleted.balances).toMatchObject({ cash: 260_000, liabilities: 200_000 });
  });

  it('gives each month the goal that applied then', async () => {
    const at = (m: number) => new Date(2026, m - 1, 1).getTime();
    await setMonthlyGoal(500_000, at(9));
    await setMonthlyGoal(800_000, at(11));
    await setMonthlyGoal(0, at(12));
    expect(await goalsForMonths([8, 9, 10, 11, 12].map(at))).toEqual([undefined, 500_000, 500_000, 800_000, undefined]);
  });
});
