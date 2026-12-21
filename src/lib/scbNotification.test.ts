import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { importBankNotification, KPLUS_CATEGORY } from './kplusIncome';
import { isUnclearScb, parseScbNotification } from './scbNotification';

describe('parseScbNotification', () => {
  it('reads likely money-in wordings', () => {
    expect(parseScbNotification('เงินเข้า', 'จำนวน 1,250.50 บาท เข้าบัญชี x1234')).toEqual({ satang: 125050 });
    expect(parseScbNotification('SCB EASY', 'คุณได้รับเงิน 85.00 บาท จาก นาย สมชาย ใจดี เข้าบัญชี x1234')).toEqual({ satang: 8500, from: 'นาย สมชาย ใจดี' });
    expect(parseScbNotification('แจ้งเตือน', 'มีเงินโอนเข้าบัญชี x1234 ฿100.00')).toEqual({ satang: 10000 });
  });
  it('does not take the balance for the amount', () => {
    expect(parseScbNotification('SCB', 'เงินเข้า 500.00 บ. บ/ช x1234 ใช้ได้ 9,234.00 บ.')).toEqual({ satang: 50000 });
  });
  it('leaves out money going out, offers and unclear amounts', () => {
    expect(parseScbNotification('โอนเงินสำเร็จ', 'โอนเงินเข้าบัญชี นาย ก 500.00 บาท')).toBeUndefined();
    expect(parseScbNotification('เงินออก', '500.00 บาท จากบัญชี x1234')).toBeUndefined();
    expect(parseScbNotification('สินเชื่อพร้อมใช้', 'รับเงินทันที 50,000.00 บาท')).toBeUndefined();
    expect(parseScbNotification('เงินเข้า', '100.00 บาท และ 200.00 บาท')).toBeUndefined();
  });
  it('shows only unclear ones to the user', () => {
    expect(isUnclearScb('แจ้งเตือน', 'รายการ 500 บาท')).toBe(true);
    expect(isUnclearScb('เงินออก', '500.00 บาท')).toBe(false);
    expect(isUnclearScb('เงินเข้า', '500.00 บาท')).toBe(false);
    expect(isUnclearScb('เข้าสู่ระบบ', 'จากอุปกรณ์ใหม่')).toBe(false);
  });
});

describe('importing SCB income', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  const time = new Date(2026, 11, 22, 10, 0).getTime();
  const n = { id: 's1', time, title: 'เงินเข้า', text: '100.00 บาท จาก สมชาย', app: 'com.scb.phone' };

  it('records income once, into the account named after SCB', async () => {
    const bank = (await db.accounts.toArray()).find((a) => a.kind === 'asset')!;
    await db.accounts.add({ ...bank, id: 'scb', name: 'SCB' });
    expect(await importBankNotification(n)).toBe(true);
    expect(await importBankNotification(n)).toBe(false);
    const [tx] = await db.transactions.toArray();
    expect(tx).toMatchObject({ type: 'income', amount: 10000, paymentAccountId: 'scb', note: 'สมชาย', slipRef: 'scb:s1' });
    expect((await db.categories.get(tx.categoryId!))?.name).toBe(KPLUS_CATEGORY);
  });
  it('uses the bank account when no account is named SCB', async () => {
    await importBankNotification(n);
    const [tx] = await db.transactions.toArray();
    expect((await db.accounts.get(tx.paymentAccountId!))?.name).toBe('บัญชีธนาคาร');
  });
  it('keeps the same amount arriving in SCB and K PLUS as two entries', async () => {
    await importBankNotification(n);
    expect(await importBankNotification({ id: 'k1', time, title: 'รายการเงินเข้า', text: 'จำนวนเงิน 100.00 บาท' })).toBe(true);
    expect(await db.transactions.count()).toBe(2);
  });
});
