import { describe, expect, it } from 'vitest';
import type { Transaction } from '../db/types';
import { buildTemplates } from './templates';

let n = 0;
const tx = (p: Partial<Transaction>): Transaction =>
  ({ id: String(n++), type: 'expense', amount: 0, datetime: 0, note: '', createdAt: 0, updatedAt: 0, ...p });

describe('buildTemplates', () => {
  it('learns repeated category + amount pairs, most frequent first', () => {
    const t = buildTemplates([
      tx({ categoryId: 'fuel', amount: 10000, datetime: 1 }),
      tx({ categoryId: 'fuel', amount: 10000, datetime: 5 }),
      tx({ categoryId: 'fuel', amount: 10000, datetime: 3 }),
      tx({ categoryId: 'food', amount: 6000, datetime: 9 }),
      tx({ categoryId: 'food', amount: 6000, datetime: 8 }),
      tx({ categoryId: 'food', amount: 4500, datetime: 7 }), // used once → not a template
    ]);
    expect(t.map((x) => [x.categoryId, x.amount, x.count])).toEqual([
      ['fuel', 10000, 3],
      ['food', 6000, 2],
    ]);
    expect(t[0].last).toBe(5);
  });

  it('keeps the auto-linked account so a loan payment template still pays the loan', () => {
    const t = buildTemplates([
      tx({ categoryId: 'loan', accountId: 'moto', amount: 50000 }),
      tx({ categoryId: 'loan', accountId: 'moto', amount: 50000 }),
    ]);
    expect(t[0]).toMatchObject({ categoryId: 'loan', accountId: 'moto', amount: 50000 });
  });

  it('learns separate templates when repeated entries have different tags', () => {
    const templates = buildTemplates([
      tx({ categoryId: 'food', amount: 500, tagIds: ['home', 'lunch'] }),
      tx({ categoryId: 'food', amount: 500, tagIds: ['lunch', 'home'] }),
      tx({ categoryId: 'food', amount: 500, tagIds: ['work'] }),
      tx({ categoryId: 'food', amount: 500, tagIds: ['work'] }),
    ]);
    expect(templates.map((item) => item.tagIds)).toEqual([['home', 'lunch'], ['work']]);
  });

  it('caps the number of templates', () => {
    const many = Array.from({ length: 20 }, (_, i) => [tx({ categoryId: `c${i}`, amount: 100 }), tx({ categoryId: `c${i}`, amount: 100 })]).flat();
    expect(buildTemplates(many)).toHaveLength(6);
  });
});
