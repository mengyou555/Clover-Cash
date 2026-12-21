import type { Account, Category, Transaction } from '../db/types';
import type { Lang } from '../i18n';
import { formatExportDateTime, startOfMonth } from './datetime';
import { accountBalance, accountEffect, summarize } from './ledger';
import { categoryLabel } from './categories';

/** A date cell; the writer turns it into a real Excel date (xlsx) or "DD/MM/YYYY HH:mm" text (csv). */
export interface DateCell {
  date: number;
}
/** Money cell in baht (not satang), formatted #,##0.00. */
export interface MoneyCell {
  baht: number;
}
export type Cell = string | DateCell | MoneyCell | null;

export interface SheetData {
  name: string;
  header: string[];
  rows: Cell[][];
  /** Column widths in characters. */
  widths: number[];
  /** Optional rows appended after a blank line (totals). */
  footer?: Cell[][];
  /** Column indexes left out of CSV (where they would duplicate another column). */
  csvOmit?: number[];
}

const L = {
  th: {
    types: { income: 'รายรับ', expense: 'รายจ่าย', asset: 'สินทรัพย์', liability: 'หนี้สิน', transfer: 'โอนย้าย', debt_payment: 'ชำระหนี้' },
    entries: 'รายการ',
    entryHeader: ['วันที่', 'วันที่ (ข้อความ)', 'ประเภท', 'หมวดหมู่', 'รายรับ (บาท)', 'รายจ่าย (บาท)', 'ชำระด้วย / รับเข้า', 'บัญชีที่เชื่อม', 'ยอดบัญชีเปลี่ยน (บาท)', 'ยอดชำระ (บาท)', 'เงินต้น (บาท)', 'ดอกเบี้ย (บาท)', 'บันทึกช่วยจำ'],
    total: 'รวม',
    net: 'กำไรสุทธิ',
    summary: 'สรุปรายเดือน',
    summaryHeader: ['เดือน', 'รายรับ (บาท)', 'รายจ่าย (บาท)', 'กำไรสุทธิ (บาท)'],
    accounts: 'บัญชี',
    accountHeader: ['ชื่อบัญชี', 'ประเภท', 'ยอดเริ่มต้น (บาท)', 'ยอดปัจจุบัน (บาท)'],
  },
  en: {
    types: { income: 'Income', expense: 'Expense', asset: 'Asset', liability: 'Liability', transfer: 'Transfer', debt_payment: 'Debt payment' },
    entries: 'Entries',
    entryHeader: ['Date', 'Date (text)', 'Type', 'Category', 'Income (THB)', 'Expense (THB)', 'Paid with / Received into', 'Linked account', 'Account change (THB)', 'Debt payment (THB)', 'Principal (THB)', 'Interest (THB)', 'Note'],
    total: 'Total',
    net: 'Net profit',
    summary: 'Monthly summary',
    summaryHeader: ['Month', 'Income (THB)', 'Expense (THB)', 'Net profit (THB)'],
    accounts: 'Accounts',
    accountHeader: ['Account', 'Type', 'Starting balance (THB)', 'Current balance (THB)'],
  },
} satisfies Record<Lang, unknown>;

const money = (satang: number): MoneyCell => ({ baht: satang / 100 });
const pad = (n: number) => String(n).padStart(2, '0');

interface ExportInput {
  txs: Transaction[];
  categories: Map<string, Category>;
  accounts: Map<string, Account>;
  /** Every entry ever, for current account balances (balances are not limited to the range). */
  allAccountTxs: Transaction[];
  lang: Lang;
  /** Display names (built-in names follow the language). */
  display: (name: string | undefined) => string;
}

/**
 * Builds the three export sheets with headers in the app language. Rows run oldest → newest, as in
 * a ledger. Unlike the app, exports keep full dates so the spreadsheet can be sorted and filtered.
 */
export function buildExport({ txs, categories, accounts, allAccountTxs, lang, display }: ExportInput): SheetData[] {
  const l = L[lang];
  const name = (x?: { name: string }) => (x ? display(x.name) : '');
  const sorted = [...txs].sort((a, b) => a.datetime - b.datetime);

  // ── Sheet 1: every entry ──
  const entryRows: Cell[][] = sorted.map((t) => {
    const cat = t.categoryId ? categories.get(t.categoryId) : undefined;
    const acc = t.accountId ? accounts.get(t.accountId) : undefined;
    const pay = t.paymentAccountId ? accounts.get(t.paymentAccountId) : undefined;
    return [
      { date: t.datetime },
      // Plain-text twin of the date for viewers that ignore Excel date formats (Sheets, Numbers, web).
      formatExportDateTime(t.datetime),
      l.types[t.type],
      cat ? categoryLabel(cat, categories, display) : name(acc),
      t.type === 'income' ? money(t.amount) : null,
      t.type === 'expense' ? money(t.amount) : t.type === 'debt_payment' && t.interestAmount ? money(t.interestAmount) : null,
      name(pay),
      name(acc),
      acc ? money(accountEffect(t, acc.kind)) : null,
      t.type === 'debt_payment' ? money(t.amount) : null,
      t.type === 'debt_payment' ? money(t.principalAmount ?? 0) : null,
      t.type === 'debt_payment' ? money(t.interestAmount ?? 0) : null,
      t.note,
    ];
  });
  const total = summarize(sorted);
  const entries: SheetData = {
    name: l.entries,
    header: l.entryHeader,
    rows: entryRows,
    widths: [18, 18, 14, 18, 14, 14, 18, 20, 20, 18, 16, 16, 30],
    footer: [
      [null, null, null, l.total, money(total.income), money(total.expense), null, null, null, null, null, null, null],
      [null, null, null, l.net, money(total.net), null, null, null, null, null, null, null, null],
    ],
    // CSV already writes the date as text, so the twin column would be an exact duplicate.
    csvOmit: [1],
  };

  // ── Sheet 2: per-month summary ──
  const months = new Map<number, Transaction[]>();
  for (const t of sorted) {
    const m = startOfMonth(t.datetime);
    const list = months.get(m);
    if (list) list.push(t);
    else months.set(m, [t]);
  }
  const summary: SheetData = {
    name: l.summary,
    header: l.summaryHeader,
    rows: [...months].map(([m, list]) => {
      const s = summarize(list);
      const d = new Date(m);
      // "2026-10": sorts correctly as text in any spreadsheet.
      return [`${d.getFullYear()}-${pad(d.getMonth() + 1)}`, money(s.income), money(s.expense), money(s.net)];
    }),
    widths: [12, 16, 16, 18],
  };

  // ── Sheet 3: account balances (as of now) ──
  const accountRows: Cell[][] = [...accounts.values()]
    .filter((a) => !a.archived)
    .sort((a, b) => (a.kind === b.kind ? a.order - b.order : a.kind === 'asset' ? -1 : 1))
    .map((a) => [name(a), l.types[a.kind], money(a.openingBalance), money(accountBalance(a, allAccountTxs))]);
  const balances: SheetData = {
    name: l.accounts,
    header: l.accountHeader,
    rows: accountRows,
    widths: [24, 12, 22, 22],
  };

  return [entries, summary, balances];
}
