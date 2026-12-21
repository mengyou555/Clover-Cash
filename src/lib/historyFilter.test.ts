import { describe, expect, it } from 'vitest';
import type { Account, Category, Tag, Transaction } from '../db/types';
import { activeFilterCount, compactBaht, filterEntries, searchEntries, totalsByDay, totalsByMonth } from './historyFilter';

const byId = <T extends { id: string }>(rows: unknown[]) => new Map((rows as T[]).map((r) => [r.id, r]));
const categories = byId<Category>([
  { id: 'food', name: 'อาหาร' }, { id: 'rice', name: 'ข้าวมันไก่', parentId: 'food' }, { id: 'fuel', name: 'น้ำมัน' },
]);
const accounts = byId<Account>([{ id: 'cash', name: 'เงินสด' }, { id: 'make', name: 'Make' }]);
const tags = byId<Tag>([{ id: 'work', name: 'งาน' }]);
const lookups = { categories, accounts, tags };
const display = (n: string | undefined) => n ?? '—';

const at = (m: number, d: number, h = 12) => new Date(2026, m, d, h).getTime();
const tx = (id: string, p: Partial<Transaction>): Transaction =>
  ({ id, type: 'expense', amount: 10_000, datetime: at(11, 1), note: '', createdAt: 0, updatedAt: 0, ...p });
const txs = [
  tx('a', { categoryId: 'rice', amount: 9_000, paymentAccountId: 'cash', note: 'มื้อเที่ยง' }),
  tx('b', { categoryId: 'food', amount: 190_000, paymentAccountId: 'make', tagIds: ['work'] }),
  tx('c', { categoryId: 'fuel', amount: 125_050, paymentAccountId: 'make', datetime: at(11, 2) }),
  tx('d', { type: 'income', amount: 50_000, accountId: 'cash', datetime: at(10, 30, 23), slipParty: 'สมชาย ใจดี' }),
];
const ids = (list: Transaction[]) => list.map((t) => t.id).join('');
const search = (q: string) => ids(searchEntries(txs, q, lookups, display));

describe('filterEntries', () => {
  it('returns everything without filters', () => expect(ids(filterEntries(txs, {}, categories))).toBe('abcd'));
  it('includes child categories under their parent, not the reverse', () => {
    expect(ids(filterEntries(txs, { categoryIds: ['food'] }, categories))).toBe('ab');
    expect(ids(filterEntries(txs, { categoryIds: ['rice'] }, categories))).toBe('a');
  });
  it('matches an account as link or payment method, and combines filters', () => {
    expect(ids(filterEntries(txs, { accountIds: ['cash'] }, categories))).toBe('ad');
    expect(ids(filterEntries(txs, { accountIds: ['cash'], types: ['income'] }, categories))).toBe('d');
    expect(ids(filterEntries(txs, { tagIds: ['work'] }, categories))).toBe('b');
  });
  it('matches any choice within a list, and ignores empty lists', () => {
    expect(ids(filterEntries(txs, { categoryIds: ['rice', 'fuel'] }, categories))).toBe('ac');
    expect(ids(filterEntries(txs, { accountIds: ['cash', 'make'], types: ['expense'], tagIds: [] }, categories))).toBe('abc');
  });
  it('counts every choice', () => expect(activeFilterCount({ types: ['income', 'expense'], tagIds: [], accountIds: undefined })).toBe(2));
});

describe('searchEntries', () => {
  it('finds notes, categories, accounts, tags and slip names, ignoring case', () => {
    expect(search('เที่ยง')).toBe('a');
    expect(search('อาหาร')).toBe('ab');
    expect(search('MAKE')).toBe('bc');
    expect(search('งาน')).toBe('b');
    expect(search('สมชาย')).toBe('d');
  });
  it('needs every word', () => expect(search('make น้ำมัน')).toBe('c'));
  it('matches amounts from the start, with or without ฿ and commas', () => {
    expect(search('90')).toBe('a');
    expect(search('฿1,250.5')).toBe('c');
    expect(search('1250')).toBe('c');
  });
  it('finds nothing for a blank query', () => expect(search('  ')).toBe(''));
});

describe('totals', () => {
  it('groups by local day and month', () => {
    const days = totalsByDay(txs);
    expect(days.get(at(11, 1, 0))).toMatchObject({ income: 0, expense: 199_000 });
    expect(days.get(at(10, 30, 0))).toMatchObject({ income: 50_000, net: 50_000 });
    const months = totalsByMonth(txs);
    expect(months.get(at(11, 1, 0))).toMatchObject({ expense: 324_050 });
    expect(months.size).toBe(2);
  });
});

describe('compactBaht', () => {
  it('stays short for a calendar cell', () => {
    expect([9_050, 123_400, 9_999_900, 12_345_600, 99_950_000, 123_456_700].map(compactBaht)).toEqual(['91', '1,234', '99,999', '123K', '1M', '1.2M']);
  });
});
