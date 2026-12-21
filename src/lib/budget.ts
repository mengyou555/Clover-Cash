import type { RecurringRule, Satang } from '../db/types';
import { startOfDay, startOfMonth } from './datetime';
import { occurrences } from './recurrence';

/**
 * Recurring expenses still to come this month (after `now`, before the month ends): money that is
 * already spoken for. Only active rules that record a counted expense or debt interest.
 */
export function pendingRecurring(rules: RecurringRule[], now: number): Satang {
  const end = startOfMonth(now, 1) - 1;
  let sum = 0;
  for (const r of rules) {
    if (!r.active || (r.template.type !== 'expense' && r.template.type !== 'debt_payment')) continue;
    const expense = r.template.type === 'debt_payment' ? r.template.interestAmount ?? 0 : r.template.amount;
    sum += occurrences(r, Math.max(now, r.lastRunDate), end).length * expense;
  }
  return sum;
}

export interface BudgetStatus {
  /** Counted expenses so far this month. */
  spent: Satang;
  /** budget − spent (negative = over budget). */
  left: Satang;
  /** Recurring expenses still due this month. */
  pending: Satang;
  /** left − pending: what can still be spent freely this month (never below 0). */
  safe: Satang;
  /** safe spread over the days left, today included. */
  perDay: Satang;
  /** spent / budget, 0..1. */
  progress: number;
  over: boolean;
}

export function budgetStatus(budget: Satang, spent: Satang, pending: Satang, now: number): BudgetStatus {
  const left = budget - spent;
  const safe = Math.max(0, left - pending);
  const daysLeft = Math.max(1, Math.round((startOfMonth(now, 1) - startOfDay(now)) / 86_400_000));
  return {
    spent,
    left,
    pending,
    safe,
    perDay: Math.floor(safe / daysLeft),
    progress: budget > 0 ? Math.min(1, Math.max(0, spent / budget)) : 0,
    over: left < 0,
  };
}
