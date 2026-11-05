import { uuid } from '../lib/uuid';
import { db } from './db';
import { ADJUSTMENT_CATEGORY_ID } from './seed';
import { addTransaction, getAccountBalance } from './transactions';
import type { Account, Category, Satang } from './types';

export type CategoryInput = Pick<Category, 'name' | 'icon' | 'color' | 'kind' | 'defaultAccountId' | 'notExpense'>;
export type AccountInput = Pick<Account, 'name' | 'icon' | 'color' | 'kind' | 'openingBalance'>;

function cleanName(name: string): string {
  const n = name.trim();
  if (!n) throw new Error('name is required');
  return n.slice(0, 40);
}

async function nextOrder(table: 'categories' | 'accounts', kind: string): Promise<number> {
  const items: { order: number; system?: boolean }[] = await db.table(table).where('kind').equals(kind).toArray();
  return items.filter((i) => !i.system).reduce((max, i) => Math.max(max, i.order), -1) + 1;
}

/** Creates (no id) or updates (id) a category. New ones go to the end of their list. */
export async function saveCategory(input: CategoryInput, id?: string): Promise<string> {
  const data = { ...input, name: cleanName(input.name) };
  if (id) {
    // put (not update) so clearing the auto-link really removes the field.
    const existing = await db.categories.get(id);
    if (!existing) throw new Error(`category ${id} not found`);
    const next: Category = { ...existing, ...data };
    if (!data.defaultAccountId) delete next.defaultAccountId;
    if (!data.notExpense) delete next.notExpense;
    await db.transaction('rw', db.categories, db.transactions, async () => {
      await db.categories.put(next);
      // "Count as expense" applies to every entry in the category, past ones included.
      if (!!existing.notExpense !== !!data.notExpense) {
        await db.transactions.where('categoryId').equals(id).modify((t) => {
          if (data.notExpense) t.notExpense = true;
          else delete t.notExpense;
        });
      }
    });
    return id;
  }
  const newId = uuid();
  if (!data.notExpense) delete data.notExpense;
  await db.categories.add({ ...data, id: newId, order: await nextOrder('categories', input.kind), archived: false });
  return newId;
}

export async function saveAccount(input: AccountInput, id?: string): Promise<string> {
  if (!Number.isInteger(input.openingBalance)) throw new Error('openingBalance must be integer satang');
  const data = { ...input, name: cleanName(input.name) };
  if (id) {
    await db.accounts.update(id, data);
    return id;
  }
  const newId = uuid();
  await db.accounts.add({ ...data, id: newId, order: await nextOrder('accounts', input.kind), archived: false });
  return newId;
}

/**
 * Removes a category from the app. If any entry still uses it, it is archived instead (hidden from
 * pickers and settings, but history keeps its name and icon). Returns what happened.
 */
export async function removeCategory(id: string): Promise<'deleted' | 'archived'> {
  return db.transaction('rw', db.categories, db.transactions, async () => {
    if ((await db.categories.get(id))?.system) throw new Error('system categories cannot be removed');
    const used = await db.transactions.where('categoryId').equals(id).count();
    if (used) {
      await db.categories.update(id, { archived: true });
      return 'archived';
    }
    await db.categories.delete(id);
    return 'deleted';
  });
}

/** Same as removeCategory, and unlinks categories that auto-linked to this account. */
export async function removeAccount(id: string): Promise<'deleted' | 'archived'> {
  return db.transaction('rw', db.accounts, db.categories, db.transactions, async () => {
    // defaultAccountId isn't indexed; the categories table is tiny, so filter in memory.
    await db.categories.filter((c) => c.defaultAccountId === id).modify((c) => {
      delete c.defaultAccountId;
    });
    const used =
      (await db.transactions.where('accountId').equals(id).count()) +
      (await db.transactions.where('paymentAccountId').equals(id).count());
    if (used) {
      await db.accounts.update(id, { archived: true });
      return 'archived';
    }
    await db.accounts.delete(id);
    return 'deleted';
  });
}

/**
 * Sets an account's CURRENT balance by logging the difference as a balance-only entry in the
 * system "แก้ไขจำนวนเงิน" category (e.g. bank ฿300 → ฿200 logs a ฿100 decrease). The history
 * keeps every change, and profit/stats are unaffected. Returns the signed difference (0 = no-op).
 */
export async function setAccountBalance(accountId: string, target: Satang, datetime = Date.now()): Promise<Satang> {
  if (!Number.isInteger(target)) throw new Error('target must be integer satang');
  const account = await db.accounts.get(accountId);
  if (!account) throw new Error(`account ${accountId} not found`);
  const current = (await getAccountBalance(accountId)) ?? account.openingBalance;
  const diff = target - current;
  if (diff === 0) return 0;
  await addTransaction({
    type: account.kind,
    amount: Math.abs(diff),
    direction: diff > 0 ? 'increase' : 'decrease',
    accountId,
    categoryId: ADJUSTMENT_CATEGORY_ID,
    datetime,
    note: '',
  });
  return diff;
}

/** Persists a new order: `ids` is the full visible list, top to bottom. */
export async function reorder(table: 'categories' | 'accounts', ids: string[]): Promise<void> {
  const t = db.table(table);
  await db.transaction('rw', t, async () => {
    await Promise.all(ids.map((id, order) => t.update(id, { order })));
  });
}
