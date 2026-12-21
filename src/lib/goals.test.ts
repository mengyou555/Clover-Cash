import { describe, expect, it } from 'vitest';
import { computeGoal, goalsFromDashboard, sortGoals, type Goal } from './goals';

// Wednesday 14 Oct 2026, noon.
const NOW = new Date(2026, 9, 14, 12).getTime();
const goal = (g: Partial<Goal>): Goal => ({ kind: 'monthly', label: 'x', current: 0, target: 500_000, ...g });

describe('computeGoal: progress and percent', () => {
  it('caps the bar at full but keeps the real percentage', () => {
    const p = computeGoal(goal({ current: 652_696 }), NOW);
    expect(p).toMatchObject({ status: 'achieved', progress: 1, percent: 131, remaining: 0, surplus: 152_696 });
  });
  it('shows an empty bar for a loss and counts the loss in what remains', () => {
    const p = computeGoal(goal({ kind: 'weekly', current: -35_600 }), NOW);
    expect(p).toMatchObject({ status: 'negative', progress: 0, percent: -7, remaining: 535_600 });
  });
  it('never rounds up to 100% before the goal is reached', () => {
    expect(computeGoal(goal({ current: 499_999 }), NOW)).toMatchObject({ percent: 99, remaining: 1 });
    expect(computeGoal(goal({ current: 500_000 }), NOW)).toMatchObject({ percent: 100, status: 'achieved' });
  });
  it('never returns negative zero', () => {
    expect(Object.is(computeGoal(goal({ current: -1 }), NOW).percent, 0)).toBe(true);
  });
  it('handles a break-even target of 0 without dividing by it', () => {
    expect(computeGoal(goal({ kind: 'daily', current: -9_000, target: 0 }), NOW)).toMatchObject({
      status: 'negative', progress: 0, percent: undefined, remaining: 9_000,
    });
    expect(computeGoal(goal({ kind: 'daily', current: 0, target: 0 }), NOW)).toMatchObject({ status: 'achieved', progress: 1 });
  });
});

describe('computeGoal: status against elapsed time', () => {
  it('uses the current day, Monday-based week and calendar month', () => {
    expect(computeGoal(goal({ kind: 'daily' }), NOW).expectedProgress).toBeCloseTo(0.5);
    expect(computeGoal(goal({ kind: 'weekly' }), NOW).expectedProgress).toBeCloseTo(2.5 / 7);
    expect(computeGoal(goal({ kind: 'monthly' }), NOW).expectedProgress).toBeCloseTo(13.5 / 31);
  });
  it('treats Sunday as the last day of the week', () => {
    const sunday = new Date(2026, 9, 18, 12).getTime();
    expect(computeGoal(goal({ kind: 'weekly' }), sunday).expectedProgress).toBeCloseTo(6.5 / 7);
  });
  it('is behind below the elapsed share and on track at or above it', () => {
    expect(computeGoal(goal({ kind: 'daily', target: 1000, current: 499 }), NOW).status).toBe('behind');
    expect(computeGoal(goal({ kind: 'daily', target: 1000, current: 500 }), NOW).status).toBe('on-track');
  });
});

describe('computeGoal: deadline', () => {
  const deadline = (g: Partial<Goal> = {}) =>
    goal({ kind: 'deadline', target: 1_000_000, startDate: '2026-10-08', endDate: '2026-10-22', ...g });

  it('counts today among the days left and spreads the rest over them', () => {
    const p = computeGoal(deadline({ current: -35_600 }), NOW);
    expect(p.daysLeft).toBe(9);
    expect(p.requiredPerDay).toBeCloseTo(1_035_600 / 9);
    expect(p.expectedProgress).toBeCloseTo(6.5 / 15);
  });
  it('still has one day on the last day, and none after it', () => {
    expect(computeGoal(deadline({ endDate: '2026-10-14' }), NOW)).toMatchObject({ daysLeft: 1, requiredPerDay: 1_000_000 });
    const over = computeGoal(deadline({ endDate: '2026-10-13' }), NOW);
    expect(over).toMatchObject({ daysLeft: 0, expectedProgress: 1, status: 'behind' });
    expect(over.requiredPerDay).toBeUndefined();
  });
  it('before the start, counts only days inside the period', () => {
    expect(computeGoal(deadline({ startDate: '2026-10-20' }), NOW)).toMatchObject({
      daysLeft: 3, expectedProgress: 0, status: 'on-track',
    });
  });
  it('needs nothing per day once reached', () => {
    expect(computeGoal(deadline({ current: 1_000_000 }), NOW).requiredPerDay).toBeUndefined();
  });
  it('works without dates or with invalid ones', () => {
    for (const endDate of [undefined, '2026-02-31', 'soon']) {
      const p = computeGoal(deadline({ startDate: undefined, endDate }), NOW);
      expect(p).toMatchObject({ status: 'on-track', expectedProgress: undefined });
      expect(p.daysLeft).toBeUndefined();
    }
  });
  it('keeps days left to deadline goals', () => {
    expect(computeGoal(goal({ kind: 'weekly' }), NOW).daysLeft).toBeUndefined();
  });
});

describe('building the list', () => {
  const labels = { daily: 'd', weekly: 'w', monthly: 'm', deadline: 'x' };
  const day = (net: number) => ({ income: 0, expense: 0, net });
  const calc = {
    today: day(-9_000), monthlyNet: 100, monthlyGoal: 0, dynamicDailyTarget: 0,
    weeklyGoal: 500_000, weeklyNet: -35_600, timedGoal: 1_000_000, timedNet: -35_600,
  };

  it('does not call a goal behind on the day it was reset, only from the next day', () => {
    const at = (d: number, h: number) => new Date(2026, 11, d, h).getTime();
    const reset = { ...calc, weeklyNet: 0, monthlyNet: 0, timedNet: 0, monthlyGoal: 500_000, weeklyResetAt: at(22, 5), monthlyResetAt: at(22, 5) };
    const goals = goalsFromDashboard(reset, 0, { startDate: at(22, 5), endDate: at(30, 23) }, labels).filter((g) => g.kind !== 'daily');
    expect(goals.map((g) => computeGoal(g, at(22, 6)).status)).toEqual(['on-track', 'on-track', 'on-track']);
    expect(goals.map((g) => computeGoal(g, at(23, 12)).status)).toEqual(['behind', 'behind', 'behind']);
  });

  it('orders today, week, month, deadline', () => {
    const kinds = (['deadline', 'monthly', 'daily', 'weekly'] as const).map((kind) => goal({ kind }));
    expect(sortGoals(kinds).map((g) => g.kind)).toEqual(['daily', 'weekly', 'monthly', 'deadline']);
  });
  it('skips goals that are not set and converts stored dates to local days', () => {
    const timed = { startDate: new Date(2026, 9, 8).getTime(), endDate: new Date(2026, 9, 23).getTime() - 1 };
    const goals = goalsFromDashboard(calc, 0, timed, labels);
    expect(goals.map((g) => g.kind)).toEqual(['weekly', 'deadline']);
    expect(goals[1]).toMatchObject({ startDate: '2026-10-08', endDate: '2026-10-22' });
  });
  it('uses the moving daily target when a monthly goal is set, else the fixed daily goal', () => {
    expect(goalsFromDashboard(calc, 80_000, undefined, labels)[0]).toMatchObject({ kind: 'daily', target: 80_000 });
    const monthly = { ...calc, monthlyGoal: 500_000, dynamicDailyTarget: 30_000 };
    expect(goalsFromDashboard(monthly, 80_000, undefined, labels)[0]).toMatchObject({ kind: 'daily', target: 30_000 });
  });
});
