import type { Account, Category, Satang, Tag, Transaction, TransactionType } from '../db/types';
import { categoryFamilyIds, categoryLabel } from './categories';
import { summarize, type DaySummary } from './ledger';
import { formatBaht } from './money';

/** History filters. Any choice within a list may match; every non-empty list must. */
export interface EntryFilter {
  types?: TransactionType[];
  /** A parent category includes its children. */
  categoryIds?: string[];
  /** Matches as the linked account or as the payment method. */
  accountIds?: string[];
  tagIds?: string[];
}

interface Lookups {
  categories: ReadonlyMap<string, Category>;
  accounts: ReadonlyMap<string, Account>;
  tags: ReadonlyMap<string, Tag>;
}

export const activeFilterCount = (f: EntryFilter) => Object.values(f).reduce((n, list) => n + (list?.length ?? 0), 0);

export function filterEntries(txs: readonly Transaction[], f: EntryFilter, categories: ReadonlyMap<string, Category>): Transaction[] {
  const family = f.categoryIds?.length ? new Set(f.categoryIds.flatMap((id) => [...categoryFamilyIds(id, categories)])) : undefined;
  const has = <T>(list: T[] | undefined, ...values: (T | undefined)[]) => !list?.length || values.some((v) => v !== undefined && list.includes(v));
  return txs.filter((tx) =>
    has(f.types, tx.type)
    && (!family || (!!tx.categoryId && family.has(tx.categoryId)))
    && has(f.accountIds, tx.accountId, tx.paymentAccountId)
    && has(f.tagIds, ...(tx.tagIds ?? [])));
}

/**
 * Words in any order; each must appear in the note, category, account, tag or slip party. A number
 * also matches amounts that start with it ("1,2" finds ฿1,250), so 90 doesn't bring up ฿1,900.
 */
export function searchEntries(
  txs: readonly Transaction[],
  query: string,
  { categories, accounts, tags }: Lookups,
  display: (name: string | undefined) => string,
): Transaction[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return txs.filter((tx) => {
    const names = [
      tx.note,
      tx.slipParty,
      tx.categoryId && categoryLabel(categories.get(tx.categoryId), categories, display),
      tx.accountId && display(accounts.get(tx.accountId)?.name),
      tx.paymentAccountId && display(accounts.get(tx.paymentAccountId)?.name),
      ...(tx.tagIds ?? []).map((id) => tags.get(id)?.name),
    ];
    const text = names.filter(Boolean).join('\n').toLocaleLowerCase();
    const amount = String(tx.amount / 100);
    return words.every((w) => {
      if (text.includes(w)) return true;
      const number = w.replace(/[฿,]/g, '');
      return /^\d+\.?\d*$/.test(number) && amount.startsWith(number);
    });
  });
}

/** Totals per local day, keyed by midnight. */
export function totalsByDay(txs: readonly Transaction[]): Map<number, DaySummary> {
  return totalsBy(txs, (ms) => new Date(ms).setHours(0, 0, 0, 0));
}

/** Totals per month, keyed by the month's first moment. */
export function totalsByMonth(txs: readonly Transaction[]): Map<number, DaySummary> {
  return totalsBy(txs, (ms) => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  });
}

/** Totals per group, where `key` maps a time to its group. */
export function totalsBy(txs: readonly Transaction[], key: (ms: number) => number): Map<number, DaySummary> {
  const groups = new Map<number, Transaction[]>();
  for (const tx of txs) {
    const k = key(tx.datetime);
    const g = groups.get(k);
    if (g) g.push(tx);
    else groups.set(k, [tx]);
  }
  return new Map([...groups].map(([k, g]) => [k, summarize(g)]));
}

/** Whole baht short enough for a calendar cell: 1,234 · 99,999 · 123K · 1.2M. */
export function compactBaht(value: Satang): string {
  const baht = Math.round(Math.abs(value) / 100);
  if (baht < 100_000) return formatBaht(baht * 100).slice(1);
  if (baht < 999_500) return `${Math.round(baht / 1000)}K`;
  return `${Math.round(baht / 100_000) / 10}M`;
}
