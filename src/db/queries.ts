import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { startOfDay, startOfMonth } from '../lib/datetime';
import { accountBalance, balanceSummary, summarize, type DaySummary } from '../lib/ledger';
import { allAccountTransactions, transactionsForAccount } from './transactions';
import { db } from './db';
import { buildTemplates } from '../lib/templates';
import { categoryFamilyIds } from '../lib/categories';
import type { Account, Category, Tag, Transaction, TransactionType } from './types';

/** Local midnight today; rolls over at midnight while the app stays open. */
export function useDayStart(): number {
  const [dayStart, setDayStart] = useState(() => startOfDay(Date.now()));
  useEffect(() => {
    const id = setInterval(() => {
      const s = startOfDay(Date.now());
      setDayStart((prev) => (prev === s ? prev : s));
    }, 60_000);
    return () => clearInterval(id);
  }, []);
  return dayStart;
}

/** Live income / expense / net for the day starting at `dayStart`. */
export function useDaySummary(dayStart: number): DaySummary | undefined {
  return useLiveQuery(async () => {
    const end = dayStart + 86_400_000;
    const [income, expense] = await Promise.all(
      (['income', 'expense'] as const).map((type) =>
        db.transactions.where('[type+datetime]').between([type, dayStart], [type, end], true, false).toArray(),
      ),
    );
    return summarize([...income, ...expense]);
  }, [dayStart]);
}

export function useRecentTransactions(limit: number) {
  return useLiveQuery(() => db.transactions.orderBy('datetime').reverse().limit(limit).toArray(), [limit]);
}

/** All entries in the month starting at `monthStart`, newest first. */
export function useMonthTransactions(monthStart: number) {
  return useLiveQuery(
    () =>
      db.transactions
        .where('datetime')
        .between(monthStart, startOfMonth(monthStart, 1), true, false)
        .reverse()
        .toArray(),
    [monthStart],
  );
}

/** One category's entries in [from, to), newest first (Stats → History drill-down). */
export function useCategoryTransactions(categoryId: string, from: number, to: number) {
  return useLiveQuery(
    async () => {
      const categories = new Map((await db.categories.toArray()).map((category) => [category.id, category]));
      const ids = categoryFamilyIds(categoryId, categories);
      const txs = await Promise.all(ids.map((id) =>
        db.transactions.where('categoryId').equals(id).filter((t) => t.datetime >= from && t.datetime < to).toArray(),
      ));
      return txs.flat().sort((a, b) => b.datetime - a.datetime);
    },
    [categoryId, from, to],
  );
}

/** Entries of one type in [from, to), via the [type+datetime] index. */
export function useRangeTransactions(type: 'income' | 'expense', from: number, to: number) {
  return useLiveQuery(
    () => db.transactions.where('[type+datetime]').between([type, from], [type, to], true, false).toArray(),
    [type, from, to],
  );
}

export function filterByTag(txs: Transaction[], tagId?: string): Transaction[] {
  return tagId ? txs.filter((tx) => tx.tagIds?.includes(tagId)) : txs;
}

/** One-tap entry templates for a type, learned from the last 60 days. */
export function useEntryTemplates(type: TransactionType) {
  return useLiveQuery(async () => {
    const now = Date.now();
    const recent = await db.transactions
      .where('[type+datetime]')
      .between([type, now - 60 * 86_400_000], [type, Infinity])
      .toArray();
    return buildTemplates(recent);
  }, [type]);
}

/**
 * Notes the rider typed before, newest first and without repeats: for the chosen category when
 * there is one, otherwise for the entry type. Feeds the one-tap suggestions under the note field.
 */
export function useRecentNotes(type: TransactionType, categoryId: string | undefined, max = 6) {
  return useLiveQuery(async () => {
    const txs = categoryId
      ? await db.transactions.where('categoryId').equals(categoryId).toArray()
      : await db.transactions.where('[type+datetime]').between([type, -Infinity], [type, Infinity]).toArray();
    return recentNotes(txs, max);
  }, [type, categoryId, max]);
}

/** Distinct non-empty notes, most recently used first. */
export function recentNotes(txs: Pick<Transaction, 'note' | 'datetime'>[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tx of [...txs].sort((a, b) => b.datetime - a.datetime)) {
    const note = tx.note?.trim();
    if (!note || seen.has(note)) continue;
    seen.add(note);
    out.push(note);
    if (out.length >= max) break;
  }
  return out;
}

/** Live balance of one account; recalculated whenever any linked entry changes. */
export function useAccountBalance(accountId: string | undefined) {
  return useLiveQuery(async () => {
    if (!accountId) return undefined;
    const account = await db.accounts.get(accountId);
    if (!account) return undefined;
    return accountBalance(account, await transactionsForAccount(accountId));
  }, [accountId]);
}

/** Live balances of every account. */
export function useAccountBalances() {
  return useLiveQuery(async () => {
    const [accounts, linked] = await Promise.all([db.accounts.toArray(), allAccountTransactions()]);
    return new Map(accounts.map((a) => [a.id, accountBalance(a, linked)]));
  }, []);
}

/** Live active accounts with their balances, in list order (for top assets and the breakdown). */
export function useAccountsWithBalances() {
  return useLiveQuery(async () => {
    const [accounts, linked] = await Promise.all([db.accounts.orderBy('order').toArray(), allAccountTransactions()]);
    return accounts.filter((a) => !a.archived).map((account) => ({ account, balance: accountBalance(account, linked) }));
  }, []);
}

/** Live Total Assets / Total Liabilities / Cash Balance for the Home dashboard. */
export function useBalanceSummary() {
  return useLiveQuery(async () => {
    const [accounts, linked, cash] = await Promise.all([
      db.accounts.toArray(),
      allAccountTransactions(),
      db.settings.get('cashAccountId'),
    ]);
    return balanceSummary(accounts, linked, (cash?.value as string | undefined) ?? '');
  }, []);
}

/** id → category/account maps for rendering transaction rows. */
export function useLookups() {
  const categories = useLiveQuery(() => db.categories.toArray(), []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), []);
  const tags = useLiveQuery(() => db.tags.toArray(), []);
  return useMemo(
    () => ({
      categories: new Map<string, Category>((categories ?? []).map((c) => [c.id, c])),
      accounts: new Map<string, Account>((accounts ?? []).map((a) => [a.id, a])),
      tags: new Map<string, Tag>((tags ?? []).map((tag) => [tag.id, tag])),
    }),
    [categories, accounts, tags],
  );
}
