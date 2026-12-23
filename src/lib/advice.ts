import type { Account, Category, Satang, Transaction } from '../db/types';
import { startOfMonth } from './datetime';
import { effectOn, summarize } from './ledger';
import { limitStatuses } from './limits';

export type AdviceGroup = 'reduce' | 'enough' | 'more';

/** One piece of advice; the screen turns `code` into words. */
export type Advice = { group: AdviceGroup; categoryId?: string } & (
  | { code: 'overspent'; amount: Satang }
  | { code: 'limitOver'; amount: Satang }
  | { code: 'limitPace'; amount: Satang; limit: Satang }
  | { code: 'limitOk'; amount: Satang }
  | { code: 'aboveUsual' | 'essentialAbove' | 'belowUsual' | 'asUsual' | 'incomeAbove' | 'incomeBelow'; amount: Satang; usual: Satang }
  | { code: 'goalPerDay'; amount: Satang; days: number }
  | { code: 'goalReached'; amount: Satang }
  | { code: 'debtUnpaid' | 'debtPaid'; amount: Satang }
  | { code: 'reserve'; days: number }
);

export interface AdviceInput {
  /** Entries from three months before this month on. */
  txs: readonly Transaction[];
  categories: ReadonlyMap<string, Category>;
  accounts: readonly Account[];
  assets: Satang;
  liabilities: Satang;
  /** As on Home: counted from the goal's reset, if it was reset. */
  goal: { target: Satang; net: Satang; perDay: Satang; daysLeft: number };
  /** Midnight today. */
  today: number;
}

const BASE_MONTHS = 3;
/** Differences below ฿200 or 20% are everyday noise. */
const MIN_DIFF = 20_000;
const MIN_RATIO = 0.2;
/** Too early in the month to compare before this day. */
const FIRST_DAY = 5;
const PACE_DAY = 7;
/** Below this many days of spending, the money at hand is thin. */
const RESERVE_DAYS = 30;
/** Never tell anyone to spend less on their health. */
const ESSENTIAL = /สุขภาพ|ค่ายา|หมอ|โรงพยาบาล|คลินิก|health|medic|doctor|hospital/i;

/**
 * What to cut, what is fine, and what to do more of this month, from simple rules on the user's own
 * figures: "usual" is the average of the same days in up to three earlier months.
 */
export function monthlyAdvice({ txs, categories, accounts, assets, liabilities, goal, today }: AdviceInput): Advice[] {
  const date = new Date(today);
  const day = date.getDate();
  const monthDays = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const sameDays = (offset: number) => {
    const from = startOfMonth(today, offset);
    const to = Math.min(new Date(new Date(from).getFullYear(), new Date(from).getMonth(), day + 1).getTime(), startOfMonth(from, 1));
    return txs.filter((t) => t.datetime >= from && t.datetime < to);
  };
  const now = sameDays(0);
  // Only months the user was already recording from the start, or their averages come out too low.
  const first = txs.reduce((min, t) => Math.min(min, t.datetime), Infinity);
  const before = Array.from({ length: BASE_MONTHS }, (_, i) => -1 - i)
    .filter((offset) => startOfMonth(today, offset) + FIRST_DAY * 86_400_000 > first)
    .map(sameDays);
  const comparable = day >= FIRST_DAY && before.length > 0;
  const average = (of: (list: readonly Transaction[]) => Satang) => Math.round(before.reduce((s, list) => s + of(list), 0) / before.length);
  const stands = (diff: Satang, usual: Satang) => Math.abs(diff) >= MIN_DIFF && Math.abs(diff) >= usual * MIN_RATIO;

  const reduce: (Advice & { amount: Satang })[] = [];
  const enough: Advice[] = [];
  const more: Advice[] = [];
  const total = summarize(now);

  // Limits come first: the user set them. They count whole families, so a subcategory can have its own.
  const limited = new Set<string>();
  for (const s of limitStatuses(categories, now, today)) {
    const categoryId = s.category.id;
    limited.add(categoryId);
    const projected = (s.spent / day) * monthDays;
    if (s.level === 'over') reduce.push({ group: 'reduce', code: 'limitOver', categoryId, amount: -s.left });
    else if (day >= PACE_DAY && projected > s.limit * 1.1) {
      reduce.push({ group: 'reduce', code: 'limitPace', categoryId, amount: Math.round(projected - s.limit), limit: s.limit });
    } else enough.push({ group: 'enough', code: 'limitOk', categoryId, amount: s.left });
  }

  if (comparable) {
    const rootOf = (id: string) => categories.get(id)?.parentId ?? id;
    const spent = (root: string) => (list: readonly Transaction[]) =>
      summarize(list.filter((t) => t.type !== 'income' && t.categoryId && rootOf(t.categoryId) === root)).expense;
    const roots = new Set(now.flatMap((t) => (t.type !== 'income' && t.categoryId ? [rootOf(t.categoryId)] : [])));
    for (const categoryId of roots) {
      const category = categories.get(categoryId);
      if (!category || category.system || limited.has(categoryId)) continue;
      const amount = spent(categoryId)(now);
      const usual = average(spent(categoryId));
      if (!amount || !usual) continue; // nothing to compare with
      const diff = amount - usual;
      const item = { categoryId, amount: Math.abs(diff), usual };
      if (!stands(diff, usual)) enough.push({ group: 'enough', code: 'asUsual', ...item });
      else if (diff < 0) enough.push({ group: 'enough', code: 'belowUsual', ...item });
      else if (ESSENTIAL.test(category.name)) enough.push({ group: 'enough', code: 'essentialAbove', ...item });
      else reduce.push({ group: 'reduce', code: 'aboveUsual', ...item });
    }

    const usualIncome = average((list) => summarize(list).income);
    const diff = total.income - usualIncome;
    if (usualIncome && stands(diff, usualIncome)) {
      const item = { amount: Math.abs(diff), usual: usualIncome };
      if (diff < 0) more.push({ group: 'more', code: 'incomeBelow', ...item });
      else enough.push({ group: 'enough', code: 'incomeAbove', ...item });
    }
  }
  reduce.sort((a, b) => b.amount - a.amount);
  if (total.net < 0) reduce.unshift({ group: 'reduce', code: 'overspent', amount: -total.net });

  if (goal.target > 0) {
    if (goal.net >= goal.target) enough.unshift({ group: 'enough', code: 'goalReached', amount: goal.target });
    else more.unshift({ group: 'more', code: 'goalPerDay', amount: goal.perDay, days: goal.daysLeft });
  }

  if (liabilities > 0) {
    // Real payments only: correcting a balance by hand (a balance-only entry) isn't paying.
    const debts = accounts.filter((a) => a.kind === 'liability' && !a.archived);
    const payments = now.filter((t) => t.type !== 'asset' && t.type !== 'liability');
    const paid = payments.reduce((sum, t) => sum + debts.reduce((s, a) => s + Math.max(0, -effectOn(t, a)), 0), 0);
    if (paid > 0) enough.push({ group: 'enough', code: 'debtPaid', amount: paid });
    else more.push({ group: 'more', code: 'debtUnpaid', amount: liabilities });
  }

  const perDay = total.expense / day;
  if (day >= PACE_DAY && perDay > 0 && assets / perDay < RESERVE_DAYS) {
    more.push({ group: 'more', code: 'reserve', days: Math.max(0, Math.floor(assets / perDay)) });
  }
  return [...reduce, ...enough, ...more];
}
