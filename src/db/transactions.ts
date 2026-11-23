import { accountBalance } from '../lib/ledger';
import { uuid } from '../lib/uuid';
import { db } from './db';
import type { Satang, Transaction } from './types';

export type NewTransaction = Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>;

function validate(input: NewTransaction) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) {
    throw new Error('amount must be a positive integer (satang)');
  }
  if (input.tipAmount !== undefined && (
    input.type !== 'income' || !Number.isInteger(input.tipAmount) || input.tipAmount < 0 || input.tipAmount > input.amount
  )) {
    throw new Error('tipAmount must be between zero and the total income amount');
  }
  if (input.tagIds !== undefined && (!Array.isArray(input.tagIds) || input.tagIds.some((id) => typeof id !== 'string'))) {
    throw new Error('tagIds must be an array of strings');
  }
  if ((input.type === 'income' || input.type === 'expense') && !input.categoryId) {
    throw new Error(`${input.type} requires a categoryId`);
  }
  if ((input.type === 'asset' || input.type === 'liability') && (!input.accountId || !input.direction)) {
    throw new Error(`${input.type} requires an accountId and direction`);
  }
  if (input.type === 'transfer') {
    if (!input.paymentAccountId || !input.accountId) throw new Error('transfer requires a from and a to account');
    if (input.paymentAccountId === input.accountId) throw new Error('transfer accounts must differ');
    if (input.categoryId || input.direction) throw new Error('transfer has no category or direction');
    return;
  }
  if (input.paymentAccountId && input.type !== 'income' && input.type !== 'expense') {
    throw new Error('only income/expense can have a payment method');
  }
}

const dedupe = (lists: Transaction[][]) => [...new Map(lists.flat().map((t) => [t.id, t])).values()];

/** Every entry that moves `accountId`, as its link target or as its payment method. */
export async function transactionsForAccount(accountId: string): Promise<Transaction[]> {
  return dedupe(await Promise.all([
    db.transactions.where('accountId').equals(accountId).toArray(),
    db.transactions.where('paymentAccountId').equals(accountId).toArray(),
  ]));
}

/** Every entry that moves any account (entries without either field are skipped by the indexes). */
export async function allAccountTransactions(): Promise<Transaction[]> {
  return dedupe(await Promise.all([
    db.transactions.orderBy('accountId').toArray(),
    db.transactions.orderBy('paymentAccountId').toArray(),
  ]));
}

/**
 * An income/expense linked to the very account that paid it would take the money out and put it
 * straight back (net ฿0, e.g. "เติมเครดิต" linked to the bank account and paid from it). The
 * payment is what happened, so the self-link is dropped.
 */
function normalize(input: NewTransaction): NewTransaction {
  if (input.type === 'income' && input.tipAmount === 0) {
    const { tipAmount: _noTip, ...withoutTip } = input;
    input = withoutTip;
  }
  if (Array.isArray(input.tagIds)) {
    const tagIds = [...new Set(input.tagIds)];
    if (tagIds.length) input = { ...input, tagIds };
    else {
      const { tagIds: _noTags, ...withoutTags } = input;
      input = withoutTags;
    }
  }
  if ((input.type === 'income' || input.type === 'expense') && input.accountId && input.accountId === input.paymentAccountId) {
    const { accountId: _selfLink, ...rest } = input;
    return rest;
  }
  return input;
}

export async function addTransaction(raw: NewTransaction): Promise<string> {
  const input = normalize(raw);
  validate(input);
  const now = Date.now();
  const id = uuid();
  await db.transactions.add({ ...input, id, createdAt: now, updatedAt: now });
  return id;
}

/** Replaces the whole entry (so removed fields, e.g. an unlinked account, really disappear). */
export async function updateTransaction(id: string, raw: NewTransaction): Promise<void> {
  const input = normalize(raw);
  validate(input);
  await db.transaction('rw', db.transactions, async () => {
    const existing = await db.transactions.get(id);
    if (!existing) throw new Error(`transaction ${id} not found`);
    await db.transactions.put({
      ...input,
      id,
      recurringId: existing.recurringId,
      createdAt: existing.createdAt,
      updatedAt: Date.now(),
    });
  });
}

/** Moves an entry to a new date/time without touching anything else (History's quick time edit). */
export async function setTransactionTime(id: string, datetime: number): Promise<void> {
  const changed = await db.transactions.update(id, { datetime, updatedAt: Date.now() });
  if (!changed) throw new Error(`transaction ${id} not found`);
}

/** Days a deleted entry stays restorable in the trash. */
export const TRASH_DAYS = 30;

/** Deletes the entry into the trash and returns it so the caller can offer Undo. */
export async function deleteTransaction(id: string, now = Date.now()): Promise<Transaction | undefined> {
  return db.transaction('rw', db.transactions, db.trash, async () => {
    const existing = await db.transactions.get(id);
    if (existing) {
      await db.transactions.delete(id);
      await db.trash.put({ id, tx: existing, deletedAt: now });
    }
    return existing;
  });
}

/** Undo / restore from the trash: puts the exact entry back. */
export async function restoreTransaction(tx: Transaction): Promise<void> {
  await db.transaction('rw', db.transactions, db.trash, async () => {
    await db.transactions.put(tx);
    await db.trash.delete(tx.id);
  });
}

/** Removes trash older than TRASH_DAYS. */
export async function purgeTrash(now = Date.now()): Promise<number> {
  return db.trash.where('deletedAt').below(now - TRASH_DAYS * 86_400_000).delete();
}

export async function getAccountBalance(accountId: string): Promise<Satang | undefined> {
  const account = await db.accounts.get(accountId);
  if (!account) return undefined;
  return accountBalance(account, await transactionsForAccount(accountId));
}
