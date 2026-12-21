import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction } from '../db/types';
import { buildExport } from './exportData';

const cat = (id: string, name: string, kind: Category['kind']): Category =>
  ({ id, name, kind, icon: 'x', color: '#000', order: 0, archived: false });
const loan: Account = { id: 'loan', name: 'ผ่อนรถ', kind: 'liability', icon: 'x', color: '#000', openingBalance: 3_000_000, order: 0, archived: false };
const tx = (p: Partial<Transaction>): Transaction =>
  ({ id: Math.random().toString(), amount: 0, type: 'expense', datetime: 0, note: '', createdAt: 0, updatedAt: 0, ...p });

describe('buildExport', () => {
  const categories = new Map([cat('ride', 'ค่ารอบ', 'income'), cat('pay', 'ผ่อนรถ', 'expense')].map((c) => [c.id, c]));
  const cash: Account = { ...loan, id: 'cash', name: 'เงินสด', kind: 'asset', openingBalance: 100000, order: 0 };
  const accounts = new Map([[cash.id, cash], [loan.id, loan]]);
  const oct = new Date(2026, 9, 7, 9).getTime();
  const txs = [
    tx({ type: 'expense', amount: 50000, categoryId: 'pay', accountId: 'loan', paymentAccountId: 'cash', datetime: oct + 3600_000, note: 'งวด ต.ค.' }),
    tx({ type: 'income', amount: 160000, categoryId: 'ride', datetime: oct }),
  ];
  const [entries, summary, balances] = buildExport({ txs, categories, accounts, allAccountTxs: txs, lang: 'th', display: (n) => n ?? '' });

  it('has Thai headers and oldest-first rows', () => {
    expect(entries.header[0]).toBe('วันที่');
    expect(entries.rows[0][2]).toBe('รายรับ');
    expect(entries.rows[0][4]).toEqual({ baht: 1600 });
  });

  it('adds a plain-text full-date twin next to the real date', () => {
    expect(entries.header[1]).toBe('วันที่ (ข้อความ)');
    expect(entries.rows[0][1]).toBe('07/10/2026 09:00');
    expect(entries.csvOmit).toEqual([1]);
  });

  it('shows the payment method and the linked account movement on the loan payment', () => {
    const pay = entries.rows[1];
    expect(pay[5]).toEqual({ baht: 500 });
    expect(pay[6]).toBe('เงินสด');
    expect(pay[7]).toBe('ผ่อนรถ');
    expect(pay[8]).toEqual({ baht: -500 });
    expect(pay[12]).toBe('งวด ต.ค.');
  });

  it('exports debt payment total and split while counting only interest as expense', () => {
    const payment = tx({
      type: 'debt_payment', amount: 30_000, principalAmount: 25_000, interestAmount: 5_000,
      categoryId: 'pay', accountId: 'loan', paymentAccountId: 'cash', datetime: oct, note: 'loan',
    });
    const [e, s, b] = buildExport({
      txs: [payment],
      categories,
      accounts,
      allAccountTxs: [payment],
      lang: 'en',
      display: (n) => n ?? '',
    });
    expect(e.rows[0][5]).toEqual({ baht: 50 });
    expect(e.rows[0].slice(9, 12)).toEqual([{ baht: 300 }, { baht: 250 }, { baht: 50 }]);
    expect(e.rows[0][8]).toEqual({ baht: -250 });
    expect(s.rows[0]).toEqual(['2026-10', { baht: 0 }, { baht: 50 }, { baht: -50 }]);
    expect(b.rows.map((row) => row[3])).toEqual([{ baht: 700 }, { baht: 29750 }]);
  });

  it('adds totals and a net profit footer', () => {
    expect(entries.footer?.[0]).toContainEqual({ baht: 1600 });
    expect(entries.footer?.[1][4]).toEqual({ baht: 1100 });
  });

  it('switches headers and built-in names to English', () => {
    const [e] = buildExport({ txs, categories, accounts, allAccountTxs: txs, lang: 'en', display: (n) => (n === 'เงินสด' ? 'Cash' : n ?? '') });
    expect(e.header[0]).toBe('Date');
    expect(e.rows[0][2]).toBe('Income');
    expect(e.rows[1][6]).toBe('Cash');
  });

  it('exports subcategory names with their parent', () => {
    const parent = cat('food', 'อาหาร', 'expense');
    const child = { ...cat('snacks', 'ของว่าง', 'expense'), parentId: parent.id };
    const [sheet] = buildExport({
      txs: [tx({ categoryId: child.id })],
      categories: new Map([[parent.id, parent], [child.id, child]]),
      accounts,
      allAccountTxs: [],
      lang: 'th',
      display: (name) => name ?? '',
    });
    expect(sheet.rows[0][3]).toBe('อาหาร · ของว่าง');
  });

  it('keeps every row the same width as the header', () => {
    for (const row of [...entries.rows, ...(entries.footer ?? [])]) expect(row).toHaveLength(entries.header.length);
  });

  it('summarises per month as sortable YYYY-MM', () => {
    expect(summary.rows).toEqual([['2026-10', { baht: 1600 }, { baht: 500 }, { baht: 1100 }]]);
  });

  it('reports current account balances from the starting balance', () => {
    // Paying ฿500 cash toward the loan: cash ฿1,000 → ฿500, loan ฿30,000 → ฿29,500.
    expect(balances.rows).toEqual([
      ['เงินสด', 'สินทรัพย์', { baht: 1000 }, { baht: 500 }],
      ['ผ่อนรถ', 'หนี้สิน', { baht: 30000 }, { baht: 29500 }],
    ]);
  });
});
