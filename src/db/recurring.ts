import Dexie from 'dexie';
import { occurrences } from '../lib/recurrence';
import { uuid } from '../lib/uuid';
import { db } from './db';
import type { RecurringRule, Transaction } from './types';

export type RepeatChoice = Pick<RecurringRule, 'frequency' | 'weekdays'> & {
  /** Time of day the repeats are recorded, in minutes after midnight (0 = start of a new day). */
  time?: number;
};

/** The default repeat time: midnight, i.e. "deduct at the start of each new day". */
export const DEFAULT_REPEAT_TIME = 0;

/** `ms` on the same day at `minutes` after midnight. */
export const atTime = (ms: number, minutes: number) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(minutes / 60), minutes % 60).getTime();
};

/** Minutes after midnight of `ms`. */
export const timeOfDay = (ms: number) => {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes();
};

/** The schedule a rule was saved with, as the repeat sheet edits it. */
export const choiceFromRule = (rule: RecurringRule): RepeatChoice => ({
  frequency: rule.frequency, weekdays: rule.weekdays, time: timeOfDay(rule.startDate),
});

/**
 * Creates a rule whose first occurrence is the entry just saved (so generation starts after it).
 * With a `time`, later occurrences land at that time of day instead of the entry's own time; one that
 * would fall later on the entry's own day is skipped, since that day already has its entry.
 */
export async function createRule(template: RecurringRule['template'], entryDate: number, repeat: RepeatChoice): Promise<string> {
  if (repeat.frequency === 'weekly' && repeat.weekdays.length === 0) throw new Error('weekly rule needs weekdays');
  const id = uuid();
  const startDate = repeat.time === undefined ? entryDate : atTime(entryDate, repeat.time);
  await db.recurring.add({
    id, template, startDate, lastRunDate: Math.max(startDate, entryDate), active: true,
    frequency: repeat.frequency, weekdays: repeat.frequency === 'weekly' ? [...repeat.weekdays].sort() : [],
  });
  return id;
}

/**
 * Generates every entry that came due since each rule last ran. Safe to call often (app start,
 * resume, every minute): IDs are deterministic (`rule@time`), so two tabs racing can't duplicate.
 * Returns how many entries were created.
 */
export async function runDueRules(now = Date.now()): Promise<number> {
  return db.transaction('rw', db.recurring, db.transactions, async () => {
    const rules = (await db.recurring.toArray()).filter((r) => r.active);
    let created = 0;
    for (const rule of rules) {
      const due = occurrences(rule, rule.lastRunDate, now);
      if (due.length) {
        const txs: Transaction[] = due.map((t) => ({
          ...rule.template,
          id: `${rule.id}@${t}`,
          datetime: t,
          recurringId: rule.id,
          createdAt: now,
          updatedAt: now,
        }));
        try {
          await db.transactions.bulkAdd(txs);
          created += txs.length;
        } catch (e) {
          // Some already existed (another tab got there first): the rest were still added.
          if (!(e instanceof Dexie.BulkError)) throw e;
          created += txs.length - e.failures.length;
        }
      }
      await db.recurring.update(rule.id, { lastRunDate: due.length ? Math.max(due.at(-1)!, rule.lastRunDate) : rule.lastRunDate });
    }
    return created;
  });
}

/**
 * Edits a rule. Only FUTURE entries change: what it already created stays as recorded, and the
 * schedule keeps its anchor day, so switching e.g. monthly → every 3 months stays on the same day of
 * the month. A new time applies from now on (nothing is back-filled for today).
 */
export async function updateRule(id: string, template: RecurringRule['template'], repeat: RepeatChoice, now = Date.now()): Promise<void> {
  if (repeat.frequency === 'weekly' && repeat.weekdays.length === 0) throw new Error('weekly rule needs weekdays');
  const rule = await db.recurring.get(id);
  if (!rule) throw new Error(`rule ${id} not found`);
  const retimed = repeat.time !== undefined && repeat.time !== timeOfDay(rule.startDate);
  await db.recurring.update(id, {
    template,
    frequency: repeat.frequency,
    weekdays: repeat.frequency === 'weekly' ? [...repeat.weekdays].sort() : [],
    ...(retimed && { startDate: atTime(rule.startDate, repeat.time!), lastRunDate: Math.max(rule.lastRunDate, now) }),
  });
}

/** Pausing skips occurrences; resuming starts again from now (no surprise back-fill). */
export async function setRuleActive(id: string, active: boolean, now = Date.now()): Promise<void> {
  await db.recurring.update(id, active ? { active, lastRunDate: now } : { active });
}

/** Stops the rule. Entries it already created stay in history. */
export async function deleteRule(id: string): Promise<void> {
  await db.recurring.delete(id);
}
