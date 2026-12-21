import { afterEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { Me2DB } from './db';

let n = 0;
let db: Me2DB;
const open = () => (db = new Me2DB(`test-${n++}`));

afterEach(() => db?.delete());

describe('Me2DB', () => {
  it('seeds starter data on first open', async () => {
    open();
    expect(await db.categories.where('kind').equals('expense').count()).toBeGreaterThan(0);
    expect(await db.categories.where('kind').equals('income').count()).toBeGreaterThan(0);
    expect(await db.accounts.count()).toBe(4);
    const income = await db.categories.where('kind').equals('income').sortBy('order');
    expect(income.map((c) => c.name)).toEqual(['ค่ารอบ', 'ทิป', 'โบนัส', 'เงินเดือน', 'การลงทุน', 'อื่นๆ']);
    expect(await db.accounts.filter((a) => a.name === 'บัญชีธนาคาร').count()).toBe(1);
    const cashId = (await db.settings.get('cashAccountId'))?.value as string;
    expect((await db.accounts.get(cashId))?.name).toBe('เงินสด');
    expect((await db.settings.get('theme'))?.value).toBe('dark');
    expect((await db.settings.get('language'))?.value).toBe('th');
  });

  it('auto-links the moto loan category to the liability account', async () => {
    open();
    const loan = await db.accounts.where('kind').equals('liability').first();
    const cat = (await db.categories.toArray()).find((c) => c.name === 'ผ่อนรถ');
    expect(cat?.defaultAccountId).toBe(loan?.id);
  });

  it('v2 migration replaces every bicycle icon', async () => {
    const name = `test-${n++}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({ categories: 'id, kind, order', accounts: 'id, kind, order', transactions: 'id', recurring: 'id', settings: 'key' });
    await v1.table('categories').bulkAdd([
      { id: 'i', kind: 'income', icon: 'bike', color: '#22d37f' },
      { id: 'e', kind: 'expense', icon: 'bike', color: '#ff6b6b' },
      { id: 'custom', kind: 'expense', icon: 'fuel', color: '#123456' },
    ]);
    await v1.table('accounts').add({ id: 'a', kind: 'liability', icon: 'bike' });
    v1.close();

    db = new Me2DB(name);
    expect((await db.categories.get('i'))?.icon).toBe('hand-coins');
    expect((await db.categories.get('e'))?.icon).toBe('motorbike');
    expect((await db.accounts.get('a'))?.icon).toBe('motorbike');
    // v3 recolour: seed colours move to the validated palette, custom colours are untouched.
    expect((await db.categories.get('i'))?.color).toBe('#199e70');
    expect((await db.categories.get('e'))?.color).toBe('#e66767');
    expect((await db.categories.get('custom'))?.color).toBe('#123456');
    // v4: existing installs get a Cash asset as the default payment method.
    const cashId = (await db.settings.get('cashAccountId'))?.value as string;
    expect((await db.accounts.get(cashId))).toMatchObject({ name: 'เงินสด', kind: 'asset' });
  });

  it('v5 migration adds the bank account and salary/investment categories, keeping "อื่นๆ" last', async () => {
    const name = `test-${n++}`;
    const v4 = new Dexie(name);
    v4.version(4).stores({
      categories: 'id, kind, order', accounts: 'id, kind, order',
      transactions: 'id, datetime, [type+datetime], categoryId, accountId, paymentAccountId, recurringId',
      recurring: 'id', settings: 'key',
    });
    await v4.table('categories').bulkAdd([
      { id: 'ride', kind: 'income', name: 'ค่ารอบ', order: 0, archived: false },
      { id: 'salary', kind: 'income', name: 'เงินเดือน', order: 1, archived: false }, // rider already made it
      { id: 'other', kind: 'income', name: 'อื่นๆ', order: 2, archived: false },
    ]);
    await v4.table('accounts').add({ id: 'cash', kind: 'asset', name: 'เงินสด', order: 0, archived: false, openingBalance: 0 });
    v4.close();

    db = new Me2DB(name);
    const income = await db.categories.where('kind').equals('income').sortBy('order');
    expect(income.map((c) => c.name)).toEqual(['ค่ารอบ', 'เงินเดือน', 'การลงทุน', 'อื่นๆ']);
    const bank = await db.accounts.filter((a) => a.name === 'บัญชีธนาคาร').toArray();
    expect(bank).toHaveLength(1);
    expect(bank[0].order).toBe(1);
  });

  it('v10 adds tag storage and a multi-entry index without changing existing transactions', async () => {
    const name = `test-${n++}`;
    const v9 = new Dexie(name);
    v9.version(9).stores({
      categories: 'id, kind, order',
      accounts: 'id, kind, order',
      transactions: 'id, datetime, [type+datetime], categoryId, accountId, paymentAccountId, recurringId, slipRef',
      recurring: 'id',
      settings: 'key',
      slipInbox: 'id, &key, addedAt',
      trash: 'id, deletedAt',
    });

    await v9.table('transactions').add({
      id: 'existing', type: 'expense', amount: 100, datetime: 1, note: '', createdAt: 1, updatedAt: 1,
    });
    v9.close();

    db = new Me2DB(name);
    expect(await db.transactions.get('existing')).toMatchObject({ amount: 100, datetime: 1 });
    await db.tags.add({ id: 'tag-a', name: 'Work', color: '#3987e5', order: 0 });
    await db.transactions.update('existing', { tagIds: ['tag-a'] });
    expect(await db.transactions.where('tagIds').equals('tag-a').count()).toBe(1);
  });

  it('v11 migrates the legacy monthly goal to the current month', async () => {
    const name = `test-${n++}`;
    const v10 = new Dexie(name);
    v10.version(10).stores({
      categories: 'id, kind, order',
      accounts: 'id, kind, order',
      transactions: 'id, datetime, [type+datetime], categoryId, accountId, paymentAccountId, recurringId, slipRef, *tagIds',
      recurring: 'id',
      settings: 'key',
      slipInbox: 'id, &key, addedAt',
      trash: 'id, deletedAt',
      tags: 'id, &name, order',
    });
    await v10.table('settings').put({ key: 'monthlyGoal', value: 3_000_000 });
    v10.close();

    db = new Me2DB(name);
    const now = new Date();
    const id = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    expect(await db.monthlyGoals.get(id)).toMatchObject({ year: now.getFullYear(), month: now.getMonth() + 1, targetAmount: 3_000_000 });
  });

  it('queries today by the [type+datetime] index', async () => {
    open();
    const now = Date.now();
    const base = { amount: 100, note: '', createdAt: now, updatedAt: now };
    await db.transactions.bulkAdd([
      { ...base, id: 'a', type: 'income', datetime: now },
      { ...base, id: 'b', type: 'expense', datetime: now },
      { ...base, id: 'c', type: 'income', datetime: now - 2 * 86_400_000 },
    ]);
    const start = new Date(now).setHours(0, 0, 0, 0);
    const todayIncome = await db.transactions
      .where('[type+datetime]')
      .between(['income', start], ['income', Infinity])
      .toArray();
    expect(todayIncome.map((t) => t.id)).toEqual(['a']);
  });
});
