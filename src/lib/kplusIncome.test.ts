import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { importBankNotification, KPLUS_CATEGORY, parseKPlusNotification } from './kplusIncome';

describe('parseKPlusNotification', () => {
  it('reads money coming in', () => {
    expect(parseKPlusNotification('รายการเงินเข้า', 'บัญชี xxx-x-x1234-x  จำนวนเงิน 1,250.50 บาท  วันที่ 28 ต.ค. 69  15:22 น.')).toEqual({ satang: 125050 });
    expect(parseKPlusNotification('เงินเข้า', 'จาก นาย สมชาย ใจดี  จำนวนเงิน 100.00 บาท')).toEqual({ satang: 10000, from: 'นาย สมชาย ใจดี' });
  });
  it('ignores money going out and anything else', () => {
    expect(parseKPlusNotification('รายการโอน/ถอน', 'บัญชี xxx-x-x1234-x  จำนวนเงิน 50.00 บาท  วันที่ 28 ต.ค. 69  15:22 น.')).toBeUndefined();
    expect(parseKPlusNotification('โปรโมชั่น', 'รับเงินคืน 5% เมื่อจ่ายด้วย K PLUS')).toBeUndefined();
  });
});

describe('importBankNotification', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });
  const n = { id: 'k1', time: new Date(2026, 9, 28, 15, 22).getTime(), title: 'รายการเงินเข้า', text: 'บัญชี xxx  จำนวนเงิน 100.00 บาท' };
  it('records income in รายรับจากลูกค้า, once', async () => {
    expect(await importBankNotification(n)).toBe(true);
    expect(await importBankNotification(n)).toBe(false);
    const txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    const cat = await db.categories.get(txs[0].categoryId!);
    expect(cat?.name).toBe(KPLUS_CATEGORY);
    expect(txs[0]).toMatchObject({ type: 'income', amount: 10000, datetime: n.time, slipRef: 'kplus:k1' });
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร');
    expect(txs[0].paymentAccountId).toBe(bank?.id);
  });
  it('links to an entry already typed by hand instead of duplicating', async () => {
    const inc = (await db.categories.toArray()).find((c) => c.kind === 'income')!;
    await db.transactions.add({ id: 'h', type: 'income', amount: 10000, categoryId: inc.id, datetime: n.time + 60_000, note: '', createdAt: 1, updatedAt: 1 });
    expect(await importBankNotification(n)).toBe(false);
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.get('h'))?.slipRef).toBe('kplus:k1');
  });
  it('does not duplicate income already recorded from the slip of the same transfer', async () => {
    const inc = (await db.categories.toArray()).find((c) => c.kind === 'income')!;
    await db.transactions.add({ id: 's', type: 'income', amount: 10000, categoryId: inc.id, datetime: n.time + 60_000, note: '', slipRef: '004:046302X', createdAt: 1, updatedAt: 1 });
    expect(await importBankNotification(n)).toBe(false);
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.get('s'))?.slipRef).toBe('004:046302X');
  });
  it('does not insert the same notification twice when imported concurrently', async () => {
    const [first, second] = await Promise.all([
      importBankNotification(n),
      importBankNotification(n),
    ]);
    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(await db.transactions.count()).toBe(1);
  });
});
