import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction } from '../db/types';
import { monthlyAdvice, type AdviceInput } from './advice';

const at = (month: number, day: number) => new Date(2026, month - 1, day, 12).getTime();
const today = new Date(2026, 11, 20).getTime();
const cat = (id: string, extra: Partial<Category> = {}): Category =>
  ({ id, name: id, icon: '', color: '', kind: 'expense', order: 0, archived: false, ...extra });
let n = 0;
const tx = (month: number, day: number, t: Partial<Transaction>): Transaction =>
  ({ id: String(n++), type: 'expense', amount: 0, note: '', createdAt: 0, updatedAt: 0, datetime: at(month, day), ...t });
const spend = (categoryId: string, amounts: [number, number][], day = 6) =>
  amounts.map(([month, baht]) => tx(month, day, { categoryId, amount: baht * 100 }));
const base: AdviceInput = {
  txs: [], categories: new Map(), accounts: [], assets: 10_000_000, liabilities: 0,
  goal: { target: 0, net: 0, perDay: 0, daysLeft: 12 }, today,
};
const run = (input: Partial<AdviceInput>, categories: Category[] = []) =>
  monthlyAdvice({ ...base, ...input, categories: new Map(categories.map((c) => [c.id, c])) });
const income = [9, 10, 11, 12].map((m) => tx(m, 2, { type: 'income', amount: 2_000_000, categoryId: 'ride' }));

describe('monthlyAdvice', () => {
  it('sorts categories by how they compare with the same days before', () => {
    const txs = [...income,
      ...spend('shop', [[10, 1000], [11, 1000], [12, 2000]]),
      ...spend('food', [[10, 1000], [11, 1000], [12, 1100]]),
      ...spend('fuel', [[10, 1000], [11, 1000], [12, 500]]),
      // After the 20th: not comparable yet.
      ...spend('food', [[11, 9000]], 28),
      ...income.slice(0, 0)];
    const advice = run({ txs }, [cat('shop'), cat('food'), cat('fuel')]);
    // The average is over September to November; September had no spending.
    expect(advice.map((a) => [a.categoryId, a.group])).toEqual([['shop', 'reduce'], ['food', 'reduce'], ['fuel', 'enough']]);
    expect(advice[0]).toMatchObject({ code: 'aboveUsual', usual: 66_667, amount: 133_333 });
  });

  it('adds subcategories to their parent and never says to cut health spending', () => {
    const txs = [...income, ...spend('coffee', [[9, 500], [10, 500], [11, 500], [12, 1500]]), ...spend('health', [[9, 100], [10, 100], [11, 100], [12, 2000]])];
    const advice = run({ txs }, [cat('drinks'), cat('coffee', { parentId: 'drinks' }), cat('health', { name: 'สุขภาพ' })]);
    expect(advice).toEqual([
      { group: 'reduce', code: 'aboveUsual', categoryId: 'drinks', amount: 100_000, usual: 50_000 },
      { group: 'enough', code: 'essentialAbove', categoryId: 'health', amount: 190_000, usual: 10_000 },
    ]);
  });

  it('goes by the limit where there is one', () => {
    const txs = [...income, ...spend('over', [[12, 1200]]), ...spend('fast', [[12, 900]]), ...spend('fine', [[12, 600]])];
    const limit = { monthlyLimit: 100_000 };
    const advice = run({ txs }, [cat('over', limit), cat('fast', limit), cat('fine', limit)]);
    expect(Object.fromEntries(advice.map((a) => [a.categoryId, a.code]))).toEqual({ over: 'limitOver', fast: 'limitPace', fine: 'limitOk' });
  });

  it('says so when more goes out than comes in', () => {
    expect(run({ txs: [tx(12, 2, { type: 'income', amount: 1000 }), ...spend('a', [[12, 50]])] }, [cat('a')])[0])
      .toEqual({ group: 'reduce', code: 'overspent', amount: 4000 });
  });

  it('asks for the goal, the debt and a reserve, or calls them done', () => {
    const loan = { id: 'loan', kind: 'liability', archived: false } as Account;
    const txs = [...income, ...spend('a', [[12, 2000]]), tx(12, 3, { type: 'liability', direction: 'decrease', accountId: 'loan', amount: 500 })];
    const input = { txs, accounts: [loan], liabilities: 900_000, assets: 100_000 };
    expect(run({ ...input, goal: { target: 600_000, net: 60_000, perDay: 45_000, daysLeft: 12 } }).map((a) => a.code))
      .toEqual(['goalPerDay', 'debtUnpaid', 'reserve']);
    const paid = tx(12, 4, { type: 'debt_payment', accountId: 'loan', paymentAccountId: 'cash', amount: 30_000, principalAmount: 25_000, interestAmount: 5_000 });
    const done = run({ ...input, txs: [...txs, paid], assets: 10_000_000, goal: { target: 600_000, net: 700_000, perDay: 0, daysLeft: 12 } });
    expect(done).toEqual([{ group: 'enough', code: 'goalReached', amount: 600_000 }, { group: 'enough', code: 'debtPaid', amount: 25_000 }]);
  });

  it('compares nothing in the first days of a month or without earlier months', () => {
    const txs = [...income, ...spend('shop', [[11, 100], [12, 5000]], 2)];
    expect(run({ txs, today: new Date(2026, 11, 3).getTime() }, [cat('shop')])).toEqual([]);
    expect(run({ txs: [tx(12, 1, { type: 'income', amount: 9_000_000 }), ...spend('shop', [[12, 5000]])] }, [cat('shop')])).toEqual([]);
  });
});
