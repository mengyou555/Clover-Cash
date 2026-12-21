import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { buildSeed, DEFAULT_SETTINGS } from './seed';
import {
  hasSettingsResetPassword,
  resetAllDataWithPassword,
  setSettingsResetPassword,
  verifySettingsResetPassword,
} from './resetSettings';

function createMemoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, String(value)),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    get length() {
      return values.size;
    },
  };
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', createMemoryStorage());
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
  vi.unstubAllGlobals();
});

describe('settings reset', () => {
  it('stores a password hash and rejects incorrect passwords', async () => {
    expect(hasSettingsResetPassword()).toBe(false);
    await expect(setSettingsResetPassword('short')).rejects.toThrow();
    await setSettingsResetPassword('rider-secret');

    expect(hasSettingsResetPassword()).toBe(true);
    expect(await verifySettingsResetPassword('wrong-password')).toBe(false);
    expect(await verifySettingsResetPassword('rider-secret')).toBe(true);
    expect(localStorage.getItem('clovercash.settings-reset-password.v1')).not.toContain('rider-secret');
  });

  it('requires the password and recreates starter data after deleting all app data', async () => {
    await db.settings.put({ key: 'language', value: 'en' });
    await db.settings.put({ key: 'dailyGoal', value: 12345 });
    const goalDate = new Date();
    await db.monthlyGoals.put({
      id: `${goalDate.getFullYear()}-${String(goalDate.getMonth() + 1).padStart(2, '0')}`,
      year: goalDate.getFullYear(),
      month: goalDate.getMonth() + 1,
      targetAmount: 12345,
    });
    const tx = { id: 'tx', type: 'income' as const, amount: 100, datetime: 1, createdAt: 1, updatedAt: 1, note: 'delete' };
    await db.transactions.add(tx);
    await db.recurring.add({
      id: 'rule',
      template: { type: 'expense', amount: 100, note: '' },
      frequency: 'daily',
      weekdays: [],
      startDate: 1,
      lastRunDate: 1,
      active: true,
    });
    await db.slipInbox.add({ id: 'slip', key: 'slip-key', reading: {}, addedAt: 1 });
    await db.trash.add({ id: 'trash', tx, deletedAt: 1 });
    await db.categories.add({ id: 'custom-category', name: 'Custom', icon: 'tag', color: '#123456', kind: 'expense', order: 100, archived: false });
    await db.accounts.add({ id: 'custom-account', name: 'Custom', icon: 'wallet', color: '#123456', kind: 'asset', openingBalance: 0, order: 100, archived: false });

    expect(await resetAllDataWithPassword('rider-secret')).toBe(false);
    expect((await db.settings.get('language'))?.value).toBe('en');
    await setSettingsResetPassword('rider-secret');
    expect(await resetAllDataWithPassword('wrong-password')).toBe(false);
    expect((await db.settings.get('language'))?.value).toBe('en');

    expect(await resetAllDataWithPassword('rider-secret')).toBe(true);

    expect((await db.settings.get('language'))?.value).toBe(DEFAULT_SETTINGS.language);
    expect((await db.settings.get('dailyGoal'))?.value).toBe(DEFAULT_SETTINGS.dailyGoal);
    expect(await db.transactions.count()).toBe(0);
    expect(await db.monthlyGoals.count()).toBe(0);
    expect(await db.recurring.count()).toBe(0);
    expect(await db.slipInbox.count()).toBe(0);
    expect(await db.trash.count()).toBe(0);
    expect(await db.accounts.count()).toBe(buildSeed().accounts.length);
    expect(await db.categories.count()).toBe(buildSeed().categories.length);
    const cashAccountId = (await db.settings.get('cashAccountId'))?.value;
    expect((await db.accounts.get(cashAccountId as string))?.name).toBe('เงินสด');
    expect(await verifySettingsResetPassword('rider-secret')).toBe(true);
  });
});
