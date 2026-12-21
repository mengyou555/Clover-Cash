import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { createRule, deleteRule, runDueRules, setRuleActive, updateRule } from './recurring';
import { addTransaction, getAccountBalance } from './transactions';

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime();

beforeEach(async () => {
  await db.delete();
  await db.open();
});

async function rentTemplate() {
  const rent = (await db.categories.toArray()).find((c) => c.name === 'ค่าห้อง')!;
  const cashId = (await db.settings.get('cashAccountId'))!.value as string;
  return { type: 'expense' as const, amount: 300000, categoryId: rent.id, paymentAccountId: cashId, note: 'ค่าห้อง' };
}

describe('recurring rules', () => {
  it('generates missed monthly entries on catch-up, with the payment method', async () => {
    const template = await rentTemplate();
    const id = await createRule(template, at(2026, 7, 1), { frequency: 'monthly', weekdays: [] });
    expect(await runDueRules(at(2026, 10, 7))).toBe(3); // Aug, Sep, Oct
    const txs = await db.transactions.where('recurringId').equals(id).sortBy('datetime');
    expect(txs.map((t) => new Date(t.datetime).getMonth() + 1)).toEqual([8, 9, 10]);
    expect(txs[0]).toMatchObject({ amount: 300000, note: 'ค่าห้อง', paymentAccountId: template.paymentAccountId });
    expect(await getAccountBalance(template.paymentAccountId)).toBe(-900000);
  });

  it('saves the first entry and rule in one transaction', async () => {
    const template = await rentTemplate();
    const datetime = at(2026, 10, 1);
    await db.transaction('rw', [db.recurring, db.transactions, db.accounts, db.categories], async () => {
      const recurringId = await createRule(template, datetime, { frequency: 'daily', weekdays: [] });
      await addTransaction({ ...template, datetime, recurringId });
    });

    expect(await db.recurring.count()).toBe(1);
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.toArray())[0].recurringId).toBeTruthy();
  });

  it('is idempotent: running twice creates nothing new', async () => {
    await createRule(await rentTemplate(), at(2026, 10, 1), { frequency: 'daily', weekdays: [] });
    expect(await runDueRules(at(2026, 10, 5, 12))).toBe(4);
    expect(await runDueRules(at(2026, 10, 5, 12))).toBe(0);
    expect(await db.transactions.count()).toBe(4);
  });

  it('two racing runs (e.g. two tabs) never duplicate', async () => {
    await createRule(await rentTemplate(), at(2026, 10, 1), { frequency: 'daily', weekdays: [] });
    await Promise.all([runDueRules(at(2026, 10, 5, 12)), runDueRules(at(2026, 10, 5, 12))]);
    expect(await db.transactions.count()).toBe(4);
  });

  it('pausing skips, resuming starts from now without back-fill', async () => {
    const id = await createRule(await rentTemplate(), at(2026, 10, 1), { frequency: 'daily', weekdays: [] });
    await setRuleActive(id, false);
    expect(await runDueRules(at(2026, 10, 5, 12))).toBe(0);
    await setRuleActive(id, true, at(2026, 10, 5, 12));
    expect(await runDueRules(at(2026, 10, 7, 12))).toBe(2); // 6th and 7th only
  });

  it('editing changes future entries only', async () => {
    const template = await rentTemplate();
    const id = await createRule(template, at(2026, 7, 1), { frequency: 'monthly', weekdays: [] });
    await runDueRules(at(2026, 9, 15)); // Aug + Sep at ฿3,000
    await updateRule(id, { ...template, amount: 350000 }, { frequency: 'monthly', weekdays: [] });
    await runDueRules(at(2026, 10, 7)); // Oct at ฿3,500
    const amounts = (await db.transactions.where('recurringId').equals(id).sortBy('datetime')).map((t) => t.amount);
    expect(amounts).toEqual([300000, 300000, 350000]);
  });

  it('daily at the start of a new day: the entry stays at its own time, repeats land at 00:00', async () => {
    const id = await createRule(await rentTemplate(), at(2026, 10, 1, 14), { frequency: 'daily', weekdays: [], time: 0 });
    expect(await runDueRules(at(2026, 10, 3, 12))).toBe(2); // 2nd and 3rd at 00:00
    const times = (await db.transactions.where('recurringId').equals(id).sortBy('datetime')).map((t) => new Date(t.datetime));
    expect(times.map((d) => [d.getDate(), d.getHours(), d.getMinutes()])).toEqual([[2, 0, 0], [3, 0, 0]]);
  });

  it('a repeat time later than the entry skips the rest of that day', async () => {
    await createRule(await rentTemplate(), at(2026, 10, 1, 9), { frequency: 'daily', weekdays: [], time: 18 * 60 });
    expect(await runDueRules(at(2026, 10, 1, 23))).toBe(0); // the 1st already has its entry
    expect(await runDueRules(at(2026, 10, 2, 19))).toBe(1); // 2nd at 18:00
  });

  it('changing the time applies from now on, without back-filling today', async () => {
    const id = await createRule(await rentTemplate(), at(2026, 10, 1, 9), { frequency: 'daily', weekdays: [], time: 0 });
    await runDueRules(at(2026, 10, 3, 12)); // 2nd, 3rd at 00:00
    await updateRule(id, await rentTemplate(), { frequency: 'daily', weekdays: [], time: 6 * 60 }, at(2026, 10, 3, 12));
    expect(await runDueRules(at(2026, 10, 3, 23))).toBe(0);
    expect(await runDueRules(at(2026, 10, 4, 7))).toBe(1);
    const last = (await db.transactions.where('recurringId').equals(id).sortBy('datetime')).at(-1)!;
    expect(new Date(last.datetime).getHours()).toBe(6);
  });

  it('weekly rules need at least one weekday', async () => {
    await expect(createRule(await rentTemplate(), at(2026, 10, 1), { frequency: 'weekly', weekdays: [] })).rejects.toThrow();
  });

  it('deleting a rule keeps the entries it created', async () => {
    const id = await createRule(await rentTemplate(), at(2026, 10, 1), { frequency: 'daily', weekdays: [] });
    await runDueRules(at(2026, 10, 3, 12));
    await deleteRule(id);
    expect(await db.recurring.count()).toBe(0);
    expect(await db.transactions.count()).toBe(2);
  });
});
