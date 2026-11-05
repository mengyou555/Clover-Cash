import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import { accountForBank, findSlipEntry, lastEntryForParty } from './slips';
import { addTransaction } from './transactions';
import type { Account } from './types';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

async function expenseCategory(name: string) {
  return (await db.categories.toArray()).find((c) => c.kind === 'expense' && c.name === name)!.id;
}

describe('slip entries', () => {
  it('finds the entry already recorded from a slip', async () => {
    const categoryId = await expenseCategory('อาหาร');
    await addTransaction({ type: 'expense', amount: 125000, categoryId, datetime: 1, note: '', slipRef: '004:ABC123' });
    expect((await findSlipEntry('004:ABC123'))?.amount).toBe(125000);
    expect(await findSlipEntry('004:OTHER')).toBeUndefined();
  });

  it("guesses from the latest entry with the same party (titles and spacing don't matter)", async () => {
    const food = await expenseCategory('อาหาร');
    const phone = await expenseCategory('เติมเงินมือถือ');
    await addTransaction({ type: 'expense', amount: 100, categoryId: food, datetime: 10, note: '', slipParty: 'นางสาว สมหญิง รักดี' });
    await addTransaction({ type: 'expense', amount: 200, categoryId: phone, datetime: 20, note: '', slipParty: 'สมหญิง  รักดี' });
    await addTransaction({ type: 'expense', amount: 300, categoryId: food, datetime: 30, note: '', slipParty: 'ร้านอื่น' });
    expect((await lastEntryForParty('expense', 'น.ส. สมหญิง รักดี'))?.categoryId).toBe(phone);
    expect(await lastEntryForParty('income', 'สมหญิง รักดี')).toBeUndefined();
  });

  it("picks the account named after the slip's bank, else the bank account", () => {
    const acc = (id: string, name: string, kind: Account['kind'] = 'asset'): Account =>
      ({ id, name, kind, icon: 'wallet', color: '#000', openingBalance: 0, order: 0, archived: false });
    const list = [acc('cash', 'เงินสด'), acc('bank', 'บัญชีธนาคาร'), acc('kbank', 'กสิกร ออมทรัพย์'), acc('card', 'บัตร SCB', 'liability')];
    expect(accountForBank(list, '004')?.id).toBe('kbank');
    expect(accountForBank(list, '014')?.id).toBe('bank'); // SCB is only a liability here
    expect(accountForBank(list, undefined)?.id).toBe('bank');
  });
});

describe('party matching ignores notes', () => {
  it('a hand-typed note with the shop name does not count as that party', async () => {
    const food = (await db.categories.toArray()).find((c) => c.kind === 'expense' && c.name === 'อาหาร')!.id;
    await addTransaction({ type: 'expense', amount: 100, categoryId: food, datetime: 10, note: 'ร้านถุงเงิน' });
    expect(await lastEntryForParty('expense', 'ร้านถุงเงิน')).toBeUndefined();
  });
});
