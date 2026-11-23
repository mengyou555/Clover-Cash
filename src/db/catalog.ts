import { uuid } from '../lib/uuid';
import { CATEGORY_PALETTE } from '../lib/palette';
import { db } from './db';
import { ADJUSTMENT_CATEGORY_ID } from './seed';
import { addTransaction, getAccountBalance } from './transactions';
import type { Account, Category, Satang, Tag } from './types';

export type CategoryInput = Pick<Category, 'name' | 'icon' | 'color' | 'kind' | 'parentId' | 'defaultAccountId' | 'notExpense'>;
export type AccountInput = Pick<Account, 'name' | 'icon' | 'color' | 'kind' | 'openingBalance'>;

function cleanTagName(name: string): string {
  const n = name.trim();
  if (!n) throw new Error('tag name is required');
  return n.slice(0, 30);
}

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
  const existingCategory = id ? await db.categories.get(id) : undefined;
  if (id && !existingCategory) throw new Error(`category ${id} not found`);
  const children = id ? await db.categories.filter((category) => category.parentId === id).toArray() : [];
  if (children.some((category) => category.kind !== data.kind)) {
    throw new Error('a parent category must keep its children kind');
  }
  if (data.parentId && children.length) {
    throw new Error('a category with subcategories cannot become a subcategory');
  }
  if (data.parentId) {
    if (data.parentId === id) throw new Error('a category cannot be its own parent');
    const parent = await db.categories.get(data.parentId);
    const preservingArchivedParent = existingCategory?.parentId === data.parentId;
    if (!parent || parent.kind !== data.kind || (parent.archived && !preservingArchivedParent) || parent.system || parent.parentId) {
      throw new Error('invalid parent category');
    }
  }
  if (id) {
    // put (not update) so clearing the auto-link really removes the field.
    const existing = existingCategory;
    if (!existing) throw new Error(`category ${id} not found`);
    const next: Category = { ...existing, ...data };
    if (!data.defaultAccountId) delete next.defaultAccountId;
    if (!data.notExpense) delete next.notExpense;
    if (!data.parentId) delete next.parentId;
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
  if (!data.parentId) delete data.parentId;
  await db.categories.add({ ...data, id: newId, order: await nextOrder('categories', input.kind), archived: false });
  return newId;
}

/** Creates or renames a tag, keeping names unique without regard to case. */
export async function saveTag(name: string, id?: string): Promise<string> {
  const clean = cleanTagName(name);
  const normalized = clean.normalize('NFKC').toLocaleLowerCase();
  const duplicate = (await db.tags.toArray()).find(
    (tag) => tag.id !== id && tag.name.normalize('NFKC').toLocaleLowerCase() === normalized,
  );
  if (duplicate) throw new Error('tag already exists');

  if (id) {
    const existing = await db.tags.get(id);
    if (!existing) throw new Error(`tag ${id} not found`);
    await db.tags.put({ ...existing, name: clean });
    return id;
  }

  const tags = await db.tags.toArray();
  const tag: Tag = {
    id: uuid(),
    name: clean,
    color: CATEGORY_PALETTE[tags.length % CATEGORY_PALETTE.length],
    order: tags.reduce((max, current) => Math.max(max, current.order), -1) + 1,
  };
  await db.tags.add(tag);
  return tag.id;
}

/** Removes a tag and its references from all transactions atomically. */
export async function removeTag(id: string): Promise<void> {
  await db.transaction('rw', db.tags, db.transactions, async () => {
    await db.transactions.where('tagIds').equals(id).modify((tx) => {
      const remaining = (tx.tagIds ?? []).filter((tagId) => tagId !== id);
      if (remaining.length) tx.tagIds = remaining;
      else delete tx.tagIds;
    });
    await db.tags.delete(id);
  });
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
    const hasChildren = (await db.categories.filter((category) => category.parentId === id).count()) > 0;
    if (used || hasChildren) {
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
