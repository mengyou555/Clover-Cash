import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, backupFileName, createBackup, parseBackup, restoreBackup, serializeBackup } from './backup';
import { db } from './db';
import { createRule } from './recurring';
import { addTransaction, getAccountBalance } from './transactions';
import { saveCategory, saveTag } from './catalog';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

async function seedSome() {
  const fuel = (await db.categories.toArray()).find((c) => c.name === 'น้ำมัน')!;
  const cashId = (await db.settings.get('cashAccountId'))!.value as string;
  await db.accounts.update(cashId, { openingBalance: 50000 });
  await addTransaction({ type: 'expense', amount: 12000, categoryId: fuel.id, paymentAccountId: cashId, datetime: Date.now(), note: 'ปั๊ม' });
  await createRule({ type: 'expense', amount: 300000, categoryId: fuel.id, note: '' }, Date.now(), { frequency: 'monthly', weekdays: [] });
  await db.settings.put({ key: 'language', value: 'en' });
  await db.settings.put({ key: 'hiddenBalanceAccountIds', value: [cashId] });
  const date = new Date();
  await db.monthlyGoals.put({
    id: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    targetAmount: 2_500_000,
  });
  return { cashId };
}

const errorCode = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof BackupError ? e.code : 'other';
  }
  return 'none';
};

describe('backup & restore', () => {
  it('round-trips everything exactly', async () => {
    const { cashId } = await seedSome();
    const text = serializeBackup(await createBackup());

    // Wipe and change things, then restore.
    await db.delete();
    await db.open();
    await db.settings.put({ key: 'language', value: 'th' });

    await restoreBackup(parseBackup(text));
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.toArray())[0].note).toBe('ปั๊ม');
    expect(await db.recurring.count()).toBe(1);
    expect(await db.monthlyGoals.toArray()).toMatchObject([{ targetAmount: 2_500_000 }]);
    expect((await db.settings.get('language'))?.value).toBe('en');
    expect((await db.settings.get('hiddenBalanceAccountIds'))?.value).toEqual([cashId]);
    expect(await getAccountBalance(cashId)).toBe(50000 - 12000);
  });

  it('backs up and restores tags and tagged transactions', async () => {
    const fuel = (await db.categories.toArray()).find((c) => c.name === 'น้ำมัน')!;
    const tagId = await saveTag('บ้าน');
    await addTransaction({ type: 'expense', amount: 100, categoryId: fuel.id, tagIds: [tagId], datetime: 1, note: '' });
    const backup = parseBackup(serializeBackup(await createBackup()));
    expect(backup.data.tags).toHaveLength(1);
    await restoreBackup(backup);
    expect(await db.tags.get(tagId)).toMatchObject({ name: 'บ้าน' });
    expect((await db.transactions.toArray())[0].tagIds).toEqual([tagId]);
  });

  it('backs up and restores subcategory parent relationships', async () => {
    const parentId = await saveCategory({ name: 'มื้ออาหาร', icon: 'utensils', color: '#ff984a', kind: 'expense' });
    const childId = await saveCategory({
      name: 'ของว่าง', icon: 'cookie', color: '#ffd53f', kind: 'expense', parentId,
    });
    const backup = parseBackup(serializeBackup(await createBackup()));
    await restoreBackup(backup);
    expect((await db.categories.get(childId))?.parentId).toBe(parentId);
  });

  it('loads a schema 9 backup that predates tags', async () => {
    const raw = JSON.parse(serializeBackup(await createBackup())) as Record<string, unknown>;
    const data = raw.data as Record<string, unknown>;
    delete data.tags;
    raw.schema = 9;
    expect(parseBackup(JSON.stringify(raw)).data.tags).toEqual([]);
  });

  it('converts an older single monthly goal into the current month on restore', async () => {
    const raw = JSON.parse(serializeBackup(await createBackup())) as { schema: number; data: { monthlyGoals?: unknown; settings: { key: string; value: unknown }[] } };
    raw.schema = 10;
    delete raw.data.monthlyGoals;
    raw.data.settings = [
      ...raw.data.settings.filter((setting) => setting.key !== 'monthlyGoal'),
      { key: 'monthlyGoal', value: 1_750_000 },
    ];
    await restoreBackup(parseBackup(JSON.stringify(raw)));
    const now = new Date();
    expect(await db.monthlyGoals.get(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`))
      .toMatchObject({ targetAmount: 1_750_000 });
  });

  it('replaces rather than merges', async () => {
    await seedSome();
    const text = serializeBackup(await createBackup());
    const fuel = (await db.categories.toArray()).find((c) => c.name === 'น้ำมัน')!;
    await addTransaction({ type: 'expense', amount: 999, categoryId: fuel.id, datetime: Date.now(), note: 'after backup' });
    await restoreBackup(parseBackup(text));
    expect((await db.transactions.toArray()).map((t) => t.note)).toEqual(['ปั๊ม']);
  });

  it('rejects damaged, foreign and newer files before touching data', async () => {
    const good = serializeBackup(await createBackup());
    expect(errorCode(() => parseBackup('not json'))).toBe('invalid');
    expect(errorCode(() => parseBackup('{"app":"other"}'))).toBe('notMe2');
    expect(errorCode(() => parseBackup(good.replace(/"schema":\d+/, '"schema":999')))).toBe('newer');
    const broken = JSON.parse(good);
    broken.data.transactions = [{ id: 'x', type: 'expense', amount: 1.5, datetime: 0 }];
    expect(errorCode(() => parseBackup(JSON.stringify(broken)))).toBe('invalid');
    broken.data.transactions = [{
      id: 'debt', type: 'debt_payment', amount: 100, principalAmount: 80, interestAmount: 30,
      datetime: 0, accountId: 'loan', paymentAccountId: 'cash',
    }];
    expect(errorCode(() => parseBackup(JSON.stringify(broken)))).toBe('invalid');
  });

  it('gives an old backup without a Cash account one on restore', async () => {
    const b = await createBackup();
    b.data.settings = b.data.settings.filter((s) => s.key !== 'cashAccountId');
    b.data.accounts = b.data.accounts.filter((a) => a.name !== 'เงินสด');
    await restoreBackup(parseBackup(serializeBackup(b)));
    const cashId = (await db.settings.get('cashAccountId'))?.value as string;
    expect((await db.accounts.get(cashId))?.name).toBe('เงินสด');
  });

  it('names files with the date', () => {
    expect(backupFileName(new Date(2026, 9, 7).getTime())).toBe('me2-backup-2026-10-07.json');
  });
});
