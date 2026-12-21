import type { Satang, Transaction } from '../db/types';

export interface EntryTemplate {
  key: string;
  type: Transaction['type'];
  amount: Satang;
  categoryId?: string;
  accountId?: string;
  paymentAccountId?: string;
  principalAmount?: Satang;
  interestAmount?: Satang;
  direction?: Transaction['direction'];
  tagIds?: string[];
  count: number;
  last: number;
}

/**
 * One-tap templates learned from the rider's own entries: the same category (or account) with the same
 * amount, used at least `minUses` times. Most frequent first, ties broken by most recent.
 */
export function buildTemplates(txs: Transaction[], max = 6, minUses = 2): EntryTemplate[] {
  const groups = new Map<string, EntryTemplate>();
  for (const t of txs) {
    const tagIds = [...(t.tagIds ?? [])].sort();
    const key = [
      t.type, t.categoryId ?? '', t.accountId ?? '', t.paymentAccountId ?? '', t.direction ?? '',
      t.amount, t.principalAmount ?? '', t.interestAmount ?? '', tagIds.join(','),
    ].join('|');
    const g = groups.get(key);
    if (g) {
      g.count += 1;
      g.last = Math.max(g.last, t.datetime);
    } else {
      groups.set(key, {
        key, type: t.type, amount: t.amount, categoryId: t.categoryId, accountId: t.accountId,
        paymentAccountId: t.paymentAccountId, direction: t.direction, tagIds, count: 1, last: t.datetime,
        principalAmount: t.principalAmount, interestAmount: t.interestAmount,
      });
    }
  }
  return [...groups.values()]
    .filter((g) => g.count >= minUses)
    .sort((a, b) => b.count - a.count || b.last - a.last)
    .slice(0, max);
}
