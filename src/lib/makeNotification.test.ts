import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { importBankNotification, KPLUS_CATEGORY } from './kplusIncome';
import { isMakeOutgoing, parseMakeNotification } from './makeNotification';

describe('parseMakeNotification', () => {
  it('ignores real money-out notifications', () => {
    expect(parseMakeNotification('💸 คุณโอน ฿600.00', 'ให้ วิชญ์รักดี; ')).toBeUndefined();
    expect(isMakeOutgoing('💸 คุณโอน ฿90.00 ')).toBe(true);
  });
  it('reads the real money-in notification', () => {
    expect(parseMakeNotification('💰 คุณได้รับเงิน ฿0.10', 'จาก นาย สมชาย ใจดี ด้วย ธนาคารกสิกรไทย')).toEqual({ satang: 10, from: 'นาย สมชาย ใจดี' });
  });
  it('reads other likely money-in wordings', () => {
    expect(parseMakeNotification('💰 คุณได้รับเงิน ฿1,250.50', 'จาก สมชาย ใจดี')).toEqual({ satang: 125050, from: 'สมชาย ใจดี' });
    expect(parseMakeNotification('เงินเข้า', 'จำนวน 100.00 บาท จาก นาย ก')).toEqual({ satang: 10000, from: 'นาย ก' });
    expect(parseMakeNotification('💸 สมชาย โอนให้คุณ ฿80.00', '')).toEqual({ satang: 8000, from: 'สมชาย' });
    expect(isMakeOutgoing('💰 คุณได้รับเงินโอน ฿80.00')).toBe(false);
  });
  it('leaves out promotions, requests and pocket moves', () => {
    expect(parseMakeNotification('รับเงินคืน ฿50.00', 'เมื่อใช้ครบ')).toBeUndefined();
    expect(parseMakeNotification('ชวนเพื่อนรับเงิน ฿50', '')).toBeUndefined();
    expect(parseMakeNotification('ย้ายเงินเข้า Cloud Pocket ฿500.00', '')).toBeUndefined();
    expect(parseMakeNotification('สมชาย ขอเงินคุณ ฿500.00', '')).toBeUndefined();
  });
});

describe('importing MAKE income', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  const time = new Date(2026, 11, 22, 10, 0).getTime();
  const n = { id: 'm1', time, title: '💰 คุณได้รับเงิน ฿100.00', text: 'จาก สมชาย', app: 'com.kasikornbank.makebykbank' };
  const addMake = async () => {
    const bank = (await db.accounts.toArray()).find((a) => a.kind === 'asset')!;
    await db.accounts.add({ ...bank, id: 'make', name: 'Make' });
  };

  it('records income once, into the account named Make', async () => {
    await addMake();
    expect(await importBankNotification(n)).toBe(true);
    expect(await importBankNotification(n)).toBe(false);
    const [tx] = await db.transactions.toArray();
    expect(tx).toMatchObject({ type: 'income', amount: 10000, paymentAccountId: 'make', note: 'สมชาย', slipRef: 'make:m1' });
    expect((await db.categories.get(tx.categoryId!))?.name).toBe(KPLUS_CATEGORY);
  });
  it('uses the bank account when there is no Make account', async () => {
    await importBankNotification(n);
    const [tx] = await db.transactions.toArray();
    expect((await db.accounts.get(tx.paymentAccountId!))?.name).toBe('บัญชีธนาคาร');
  });
  it('keeps the same amount arriving in K PLUS and MAKE as two entries', async () => {
    await importBankNotification(n);
    expect(await importBankNotification({ id: 'k1', time, title: 'รายการเงินเข้า', text: 'จำนวนเงิน 100.00 บาท' })).toBe(true);
    expect(await db.transactions.count()).toBe(2);
  });
  it("skips the user's own transfer into Make that is already recorded", async () => {
    await addMake();
    const cash = (await db.accounts.toArray()).find((a) => a.name === 'เงินสด')!;
    await db.transactions.add({ id: 't', type: 'transfer', amount: 10000, paymentAccountId: cash.id, accountId: 'make', datetime: time - 60_000, note: '', createdAt: 1, updatedAt: 1 });
    expect(await importBankNotification(n)).toBe(false);
    expect(await db.transactions.count()).toBe(1);
  });
});
