import type { Frequency, RecurringRule, Weekday } from '../db/types';

/** Repeat options in the order the UI lists them (weekdays are picked separately). */
export const FREQUENCIES: Exclude<Frequency, 'weekly'>[] = [
  'daily', 'monthly', 'yearly', 'every2months', 'every3months', 'every6months',
];

const MONTH_STEP: Partial<Record<Frequency, number>> = {
  monthly: 1, every2months: 2, every3months: 3, every6months: 6, yearly: 12,
};

/** Hard cap so a rule left for years can't flood the database in one catch-up. */
export const MAX_CATCH_UP = 1000;

const daysInMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** `start` moved forward `months` months at the same wall-clock time; the 31st clamps to short months. */
export function addMonthsClamped(start: number, months: number): number {
  const s = new Date(start);
  const target = s.getMonth() + months;
  const y = s.getFullYear() + Math.floor(target / 12);
  const m = ((target % 12) + 12) % 12;
  return new Date(y, m, Math.min(s.getDate(), daysInMonth(y, m)), s.getHours(), s.getMinutes()).getTime();
}

type RuleTiming = Pick<RecurringRule, 'frequency' | 'weekdays' | 'startDate'> &
  Partial<Pick<RecurringRule, 'lastRunDate'>>;

/**
 * Every occurrence in (after, until], never before the rule's start. Occurrences keep the start's
 * time of day. Day-based rules step calendar days (DST-safe); month-based rules step from the start.
 */
export function occurrences(rule: RuleTiming, after: number, until: number, max = MAX_CATCH_UP): number[] {
  const out: number[] = [];
  const s = new Date(rule.startDate);
  const step = MONTH_STEP[rule.frequency];

  if (step) {
    for (let k = 0; out.length < max; k++) {
      const t = addMonthsClamped(rule.startDate, k * step);
      if (t > until) break;
      if (t > after) out.push(t);
    }
    return out;
  }

  // Day-based: start at whichever is later, the rule start or the day of `after`.
  const from = new Date(Math.max(rule.startDate, after));
  const days = new Set<Weekday>(rule.weekdays);
  for (let i = 0; out.length < max; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i, s.getHours(), s.getMinutes());
    const t = d.getTime();
    if (t > until) break;
    if (t <= after || t < rule.startDate) continue;
    if (rule.frequency === 'daily' || days.has(d.getDay() as Weekday)) out.push(t);
  }
  return out;
}

/** The next occurrence strictly after `now` (for "next: 7 Nov" in the list). */
export function nextOccurrence(rule: RuleTiming, now: number): number | undefined {
  // Two years ahead covers every frequency, including yearly.
  const after = Math.max(now, rule.lastRunDate ?? now);
  return occurrences(rule, after, addMonthsClamped(after, 25), 1)[0];
}
