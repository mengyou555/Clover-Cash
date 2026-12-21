import type { Category, Transaction } from '../db/types';
import { toDateKey, type Goal, type GoalStatus } from '../lib/goals';
import type { DaySummary } from '../lib/ledger';

export type Scenario = 'mock' | GoalStatus;

const today = new Date();
/** Noon today, so elapsed-time results don't depend on when the prototype is opened. */
export const NOW = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12).getTime();
const day = (offset: number) => toDateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset).getTime());

const LABELS = { daily: 'วันนี้', weekly: 'สัปดาห์นี้', monthly: 'เดือนนี้', deadline: 'กำหนดเวลา' };

/** Today + 8 = 9 days left, because today still counts. */
const DEADLINE = { startDate: day(-6), endDate: day(8) };

/** The figures from the original screenshot, in satang. */
const MOCK: { summary: DaySummary; goals: Goal[] } = {
  // The ฿90 loss comes from an expense hidden from Stats, so both shown totals are ฿0.
  summary: { income: 0, expense: 0, net: -9_000 },
  goals: [
    { kind: 'monthly', label: LABELS.monthly, current: 652_696, target: 500_000 },
    { kind: 'weekly', label: LABELS.weekly, current: -35_600, target: 500_000 },
    { kind: 'deadline', label: LABELS.deadline, current: -35_600, target: 1_000_000, ...DEADLINE },
  ],
};

/** Share of every target already earned. Each period below is about half gone. */
const RATIO: Record<GoalStatus, number> = { achieved: 1.31, 'on-track': 0.7, behind: 0.3, negative: -0.07 };

export function scenario(name: Scenario): { summary: DaySummary; goals: Goal[]; dailyTarget: number } {
  if (name === 'mock') return { ...MOCK, dailyTarget: 0 };
  const dailyTarget = 80_000;
  const at = (target: number) => Math.round(target * RATIO[name]);
  const net = at(dailyTarget);
  const expense = 12_000;
  return {
    dailyTarget,
    summary: { income: net + expense, expense, net },
    goals: [
      { kind: 'daily', label: LABELS.daily, current: net, target: dailyTarget },
      { kind: 'weekly', label: LABELS.weekly, current: at(500_000), target: 500_000, startDate: day(-3), endDate: day(3) },
      { kind: 'monthly', label: LABELS.monthly, current: at(2_000_000), target: 2_000_000, startDate: day(-14), endDate: day(15) },
      { kind: 'deadline', label: LABELS.deadline, current: at(1_000_000), target: 1_000_000, ...DEADLINE },
    ],
  };
}

const category = (id: string, name: string, icon: string, color: string, kind: Category['kind']): Category =>
  ({ id, name, icon, color, kind, order: 0, archived: false });
export const CATEGORIES = new Map([
  category('fuel', 'น้ำมัน', 'fuel', '#f97316', 'expense'),
  category('ride', 'ค่ารอบ', 'bike', '#22c55e', 'income'),
].map((c) => [c.id, c]));

const tx = (id: string, type: 'income' | 'expense', categoryId: string, amount: number, hoursAgo: number): Transaction => {
  const datetime = NOW - hoursAgo * 3_600_000;
  return { id, type, categoryId, amount, datetime, note: '', createdAt: datetime, updatedAt: datetime };
};
export const RECENT = [
  tx('1', 'expense', 'fuel', 9_000, 2),
  tx('2', 'income', 'ride', 45_000, 20),
  tx('3', 'expense', 'fuel', 12_000, 26),
  tx('4', 'income', 'ride', 38_000, 28),
];
