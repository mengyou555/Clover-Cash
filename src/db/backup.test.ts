import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, backupFileName, createBackup, parseBackup, restoreBackup, serializeBackup } from './backup';
import { db } from './db';
import { createRule } from './recurring';
import { addTransaction, getAccountBalance } from './transactions';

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
    expect((await db.settings.get('language'))?.value).toBe('en');
    expect(await getAccountBalance(cashId)).toBe(50000 - 12000);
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
