import type { DashboardCalculation } from '../db/queries';
import type { Satang, TimedGoal } from '../db/types';

export type GoalKind = 'daily' | 'weekly' | 'monthly' | 'deadline';
export type GoalStatus = 'achieved' | 'on-track' | 'behind' | 'negative';

/** View model shared by every goal row. Nothing here is stored; it is built from the saved goals. */
export interface Goal {
  kind: GoalKind;
  label: string;
  /** Net profit so far in the goal's period. */
  current: Satang;
  target: Satang;
  /** Local "YYYY-MM-DD", inclusive. Daily/weekly/monthly default to the period containing `now`; a weekly/monthly start means it was reset then. */
  startDate?: string;
  endDate?: string;
  /** A reset goal is only compared with the time gone from here on: the midnight after the reset. */
  paceFrom?: number;
}

export interface GoalProgress {
  status: GoalStatus;
  /** Bar length in [0, 1]. */
  progress: number;
  /** Real percentage: may be negative or above 100. Undefined when the target is 0. */
  percent: number | undefined;
  /** target − current, never below 0. */
  remaining: Satang;
  /** How far over the target, 0 until it is reached. */
  surplus: Satang;
  /** Share of the period already gone, in [0, 1]. Undefined when the period is unknown. */
  expectedProgress: number | undefined;
  /** Deadline goals only: days left with today included; 0 once the period has ended. */
  daysLeft?: number;
  /** Deadline goals only: exact amount needed per remaining day. Undefined once ended or reached. */
  requiredPerDay?: number;
}

export const GOAL_ORDER: readonly GoalKind[] = ['daily', 'weekly', 'monthly', 'deadline'];

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const pad = (n: number) => String(n).padStart(2, '0');

/** Epoch ms → local "YYYY-MM-DD". */
export function toDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" → local midnight, or undefined if it isn't a real date. */
function parseDateKey(key: string | undefined): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '');
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return toDateKey(d.getTime()) === key ? d : undefined;
}

const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const nextMidnight = (ms: number) => addDays(new Date(ms), 1).getTime();
/** Calendar days from a to b, unaffected by daylight-saving shifts. */
const daysBetween = (a: Date, b: Date) =>
  (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000;

/** The goal's period as local midnights [start, end): `end` is the day after the last day. */
function goalPeriod(goal: Goal, now: number): { start: Date | undefined; end: Date | undefined } {
  const n = new Date(now);
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  let start: Date | undefined;
  let end: Date | undefined;
  if (goal.kind === 'daily') {
    start = today;
    end = addDays(today, 1);
  } else if (goal.kind === 'weekly') {
    start = addDays(today, -((today.getDay() + 6) % 7)); // Monday, like startOfWeek()
    end = addDays(start, 7);
  } else if (goal.kind === 'monthly') {
    start = new Date(today.getFullYear(), today.getMonth(), 1);
    end = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  }
  const customEnd = parseDateKey(goal.endDate);
  return { start: parseDateKey(goal.startDate) ?? start, end: customEnd ? addDays(customEnd, 1) : end };
}

export function computeGoal(goal: Goal, now = Date.now()): GoalProgress {
  const { current, target } = goal;
  const achieved = current >= target;
  const ratio = target > 0 ? current / target : undefined;
  const { start, end } = goalPeriod(goal, now);
  const from = goal.paceFrom ?? start?.getTime();
  const expectedProgress = from !== undefined && end && end.getTime() > from
    ? clamp01((now - from) / (end.getTime() - from))
    : undefined;

  const status: GoalStatus = achieved ? 'achieved'
    : current < 0 ? 'negative'
    : ratio !== undefined && expectedProgress !== undefined && ratio < expectedProgress ? 'behind'
    : 'on-track';

  // Rounding must never claim 100% before the goal is actually reached. `|| 0` turns −0 into 0.
  const rounded = ratio === undefined ? undefined : Math.round(ratio * 100) || 0;
  const result: GoalProgress = {
    status,
    progress: ratio === undefined ? (achieved ? 1 : 0) : clamp01(ratio),
    percent: rounded !== undefined && !achieved ? Math.min(99, rounded) : rounded,
    remaining: Math.max(0, target - current),
    surplus: Math.max(0, current - target),
    expectedProgress,
  };

  if (goal.kind === 'deadline' && end) {
    // Before the period starts, only the days inside it count.
    const from = start && start.getTime() > now ? start : new Date(now);
    result.daysLeft = Math.max(0, daysBetween(from, end));
    if (!achieved && result.daysLeft > 0) result.requiredPerDay = (target - current) / result.daysLeft;
  }
  return result;
}

/** Today → week → month → deadline, whatever order they come in. */
export function sortGoals(goals: readonly Goal[]): Goal[] {
  return [...goals].sort((a, b) => GOAL_ORDER.indexOf(a.kind) - GOAL_ORDER.indexOf(b.kind));
}

type DashboardGoals = Pick<
  DashboardCalculation,
  'today' | 'monthlyNet' | 'monthlyGoal' | 'monthlyResetAt' | 'dynamicDailyTarget' | 'weeklyGoal' | 'weeklyNet' | 'weeklyResetAt' | 'timedGoal' | 'timedNet'
>;

/** Real data → rows. Goals that aren't set (target 0) are left out. */
export function goalsFromDashboard(
  calc: DashboardGoals,
  dailyGoal: Satang,
  timed: Pick<TimedGoal, 'startDate' | 'endDate'> | undefined,
  labels: Record<GoalKind, string>,
): Goal[] {
  // A reset week or month starts on the day of the reset, so its pace is judged from there.
  const since = (resetAt: number | undefined) => (resetAt === undefined ? {} : { startDate: toDateKey(resetAt), paceFrom: nextMidnight(resetAt) });
  // A deadline goal that doesn't start at midnight was reset at that moment.
  const timedReset = timed && timed.startDate !== new Date(timed.startDate).setHours(0, 0, 0, 0);
  const goals: Goal[] = [
    // Same rule as Home: a monthly goal replaces the fixed daily goal with a moving daily target.
    { kind: 'daily', label: labels.daily, current: calc.today.net, target: calc.monthlyGoal > 0 ? calc.dynamicDailyTarget : dailyGoal },
    { kind: 'weekly', label: labels.weekly, current: calc.weeklyNet, target: calc.weeklyGoal, ...since(calc.weeklyResetAt) },
    { kind: 'monthly', label: labels.monthly, current: calc.monthlyNet, target: calc.monthlyGoal, ...since(calc.monthlyResetAt) },
    {
      kind: 'deadline',
      label: labels.deadline,
      current: calc.timedNet,
      target: calc.timedGoal,
      startDate: timed && toDateKey(timed.startDate),
      endDate: timed && toDateKey(timed.endDate),
      ...(timedReset && { paceFrom: nextMidnight(timed.startDate) }),
    },
  ];
  return goals.filter((g) => g.target > 0);
}
