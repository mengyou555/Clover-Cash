import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/db';
import { addTransaction } from '../../db/transactions';
import { importBankNotification } from '../kplusIncome';
import { importSlip } from './autoImport';
import type { SlipReading } from './readSlip';

const NOW = new Date(2026, 9, 14, 12, 0).getTime();

beforeEach(async () => {
  await db.delete();
  await db.open();
});

/** A clean KBank slip read: ref 016287085229… = day 287 (14 Oct) 08:52:29. */
const reading = (ref: string, party: string, satang = 10000): SlipReading => ({
  thumb: '',
  qrText: 'x',
  qr: { kind: 'bank', bank: '004', ref, crcOk: true },
  parsed: {
    amount: { satang, sure: true },
    datetime: undefined,
    ref,
    parties: [{ name: 'นาย ทดสอบ ก', bank: '004' }, { name: party }],
    senderBank: '004',
    bankMentions: ['004'],
  },
});

describe('importSlip', () => {
  it('saves straight away for a party recorded before (same category and payment)', async () => {
    const food = (await db.categories.toArray()).find((c) => c.name === 'อาหาร')!;
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    await addTransaction({ type: 'expense', amount: 5000, categoryId: food.id, paymentAccountId: bank.id, datetime: NOW - 86_400_000, note: '', slipParty: 'ร้านถุงเงิน' });
    expect(await importSlip(reading('016287085229BQR05114', 'ร้านถุงเงิน'), NOW)).toBe('saved');
    const tx = await db.transactions.where('slipRef').equals('004:016287085229BQR05114').first();
    expect(tx).toMatchObject({ type: 'expense', amount: 10000, categoryId: food.id, paymentAccountId: bank.id });
    expect(new Date(tx!.datetime).getDate()).toBe(14);
    // The same slip again is skipped.
    expect(await importSlip(reading('016287085229BQR05114', 'ร้านถุงเงิน'), NOW)).toBe('skipped');
  });

  it('saves a slip from a new party straight away, in อื่นๆ, once', async () => {
    expect(await importSlip(reading('016287092755APP11069', 'ร้านใหม่'), NOW)).toBe('saved');
    expect(await importSlip(reading('016287092755APP11069', 'ร้านใหม่'), NOW)).toBe('skipped');
    const tx = await db.transactions.where('slipRef').equals('004:016287092755APP11069').first();
    expect((await db.categories.get(tx!.categoryId!))?.name).toBe('อื่นๆ');
  });

  it('links a slip to the same entry typed by hand instead of duplicating it', async () => {
    const food = (await db.categories.toArray()).find((c) => c.name === 'อาหาร')!;
    const when = new Date(2026, 9, 14, 8, 50).getTime();
    await addTransaction({ type: 'expense', amount: 10000, categoryId: food.id, datetime: when, note: '' });
    expect(await importSlip(reading('016287085229BQR05114', 'ปตท.'), NOW)).toBe('skipped');
    expect(await db.transactions.count()).toBe(1);
    expect((await db.transactions.toArray())[0].slipRef).toBe('004:016287085229BQR05114');
  });
});

describe('auto-imported top-ups', () => {
  it('are kept out of expense totals and stats', async () => {
    const topup = { id: 'topup', name: 'เติมเครดิต', icon: 'receipt', color: '#888', kind: 'expense' as const, order: 50, archived: false };
    await db.categories.add(topup);
    await addTransaction({ type: 'expense', amount: 1000, categoryId: 'topup', datetime: NOW - 86_400_000, note: '', slipParty: 'SERVICES (TH) LTD' });
    expect(await importSlip(reading('016288011641AOR08008', 'SERVICES (TH) LTD'), NOW)).toBe('saved');
    const tx = await db.transactions.where('slipRef').equals('004:016288011641AOR08008').first();
    expect(tx).toMatchObject({ categoryId: 'topup', notExpense: true });
  });
});

describe('MAKE by KBank slips', () => {
  const slip = (receiver: string, sender = 'ng ร', ref = '0462875o9eu6h1qiBu8E', satang = 20000): SlipReading => ({
    ...reading(ref, receiver, satang),
    parsed: {
      ...reading(ref, receiver, satang).parsed,
      datetime: { ms: new Date(2026, 5, 1, 6, 23).getTime(), sure: false },
      parties: [{ name: sender, bank: '004', role: 'from' }, { name: receiver, role: 'to' }],
      makeApp: true,
    },
  });
  const addMake = async () => {
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    await db.accounts.add({ ...bank, id: 'make', name: 'Make' });
    return bank;
  };

  it('are expenses paid from Make, on the day in the reference at the printed time', async () => {
    await addMake();
    expect(await importSlip(slip('รักษ์ไต เมดิคอล'), NOW)).toBe('saved');
    const tx = (await db.transactions.toArray())[0];
    expect(tx).toMatchObject({ type: 'expense', amount: 20000, paymentAccountId: 'make', note: 'รักษ์ไต เมดิคอล', datetime: new Date(2026, 9, 14, 6, 23).getTime() });
    expect(await importSlip(slip('รักษ์ไต เมดิคอล'), NOW)).toBe('skipped');
  });
  it('are paid from the bank account when there is no Make account', async () => {
    await importSlip(slip('ร้านค้า'), NOW);
    const tx = (await db.transactions.toArray())[0];
    expect((await db.accounts.get(tx.paymentAccountId!))?.name).toBe('บัญชีธนาคาร');
    expect(tx.type).toBe('expense');
  });
  it('are a transfer when the receiver is the user', async () => {
    const bank = await addMake();
    expect(await importSlip(slip('นาย วิชญ์ รักดี', 'วิชญ์ ร'), NOW)).toBe('saved');
    expect((await db.transactions.toArray())[0]).toMatchObject({ type: 'transfer', paymentAccountId: 'make', accountId: bank.id });
  });
  it('remember a receiver whose entry was changed to a transfer', async () => {
    const bank = await addMake();
    await addTransaction({ type: 'transfer', amount: 500, paymentAccountId: 'make', accountId: bank.id, datetime: NOW - 86_400_000, note: '', slipParty: '30 nF รักดี' });
    await importSlip(slip('30 nF รักดี'), NOW);
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['transfer', 'transfer']);
  });
  it('leave K PLUS income recorded from its notification alone', async () => {
    await addMake();
    const inc = (await db.categories.toArray()).find((c) => c.kind === 'income')!;
    await addTransaction({ type: 'income', amount: 20000, categoryId: inc.id, datetime: new Date(2026, 9, 14, 6, 24).getTime(), note: '', slipRef: 'kplus:x' });
    expect(await importSlip(slip('สมชาย ใจดี'), NOW)).toBe('skipped');
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['income']);
  });

  // MAKE → the user's own K PLUS: the notification and the slip describe one transfer, in either order.
  const arrived = { id: 'k1', time: new Date(2026, 9, 14, 6, 23, 40).getTime(), title: 'รายการเงินเข้า', text: 'บัญชี xxx  จำนวนเงิน 200.00 บาท' };
  const own = () => slip('วิชญ์ รักดี', 'วิชญ์ ร');
  it('turn the K PLUS income of the user\'s own transfer into a transfer', async () => {
    const bank = await addMake();
    await importBankNotification(arrived);
    expect(await importSlip(own(), NOW)).toBe('saved');
    expect(await importSlip(own(), NOW)).toBe('skipped');
    expect(await importBankNotification(arrived)).toBe(false);
    const txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ type: 'transfer', amount: 20000, paymentAccountId: 'make', accountId: bank.id });
    expect(txs[0].categoryId).toBeUndefined();
  });
  it('do so even when the first name was misread, but only if the money arrived right then', async () => {
    await addMake();
    const misread = () => slip('© nF รักดี', 'วิซณ์ ร');
    await importBankNotification(arrived);
    expect(await importSlip(misread(), NOW)).toBe('saved');
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['transfer']);
    await db.transactions.clear();
    await importBankNotification({ ...arrived, time: arrived.time - 2 * 60_000 });
    expect(await importSlip(misread(), NOW)).toBe('skipped');
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['income']);
  });
  it('are not recorded again as income when the notification comes after the slip', async () => {
    await addMake();
    await importSlip(own(), NOW);
    expect(await importBankNotification(arrived)).toBe(false);
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['transfer']);
  });
  it('become the transfer when the K PLUS notification comes late and the name was misread', async () => {
    const bank = await addMake();
    await importSlip(slip('© nF รักดี', 'วิซณ์ ร'), NOW);
    expect((await db.transactions.toArray())[0]).toMatchObject({ type: 'expense', maybeOwn: true });
    expect(await importBankNotification(arrived)).toBe(false);
    expect(await importBankNotification(arrived)).toBe(false);
    const txs = await db.transactions.toArray();
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ type: 'transfer', paymentAccountId: 'make', accountId: bank.id });
    expect(txs[0]).not.toHaveProperty('categoryId');
    expect(txs[0]).not.toHaveProperty('maybeOwn');
  });
  it('to someone else stay an expense, and a customer paying the same amount stays income', async () => {
    await addMake();
    await importSlip(slip('สมชาย ใจดี', 'วิซณ์ ร'), NOW);
    expect(await importBankNotification(arrived)).toBe(true);
    expect((await db.transactions.toArray()).map((t) => t.type).sort()).toEqual(['expense', 'income']);
  });

  // K PLUS → the user's own MAKE. The slip's reference carries the exact time: 14 Oct 08:52:29.
  const kplusSlip = (receiver = '© nF รักดี'): SlipReading => {
    const r = reading('016287085229BTF05114', receiver, 7000);
    return { ...r, parsed: { ...r.parsed, parties: [{ name: 'นาย วิซณ์ ร', bank: '004', role: 'from' }, { name: receiver, bank: '004', role: 'to' }] } };
  };
  const inMake = (from = 'นาย วิชญ์ รักดี', seconds = 31) => ({
    id: 'm1', app: 'com.kasikornbank.makebykbank', time: new Date(2026, 9, 14, 8, 52, seconds).getTime(),
    title: '💰 คุณได้รับเงิน ฿70.00', text: `จาก ${from} ด้วย ธนาคารกสิกรไทย`,
  });
  it('record K PLUS → own MAKE as one transfer, whichever is read first', async () => {
    const bank = await addMake();
    for (const slipFirst of [false, true]) {
      await db.transactions.clear();
      if (slipFirst) await importSlip(kplusSlip(), NOW);
      await importBankNotification(inMake());
      if (!slipFirst) await importSlip(kplusSlip(), NOW);
      expect(await importSlip(kplusSlip(), NOW)).toBe('skipped');
      expect(await importBankNotification(inMake())).toBe(false);
      const txs = await db.transactions.toArray();
      expect(txs).toHaveLength(1);
      expect(txs[0]).toMatchObject({ type: 'transfer', amount: 7000, paymentAccountId: bank.id, accountId: 'make' });
    }
  });
  it('keep a K PLUS payment and money into MAKE from someone else apart', async () => {
    await addMake();
    await importBankNotification(inMake('นาย สมชาย ใจดี'));
    await importSlip(kplusSlip(), NOW);
    expect((await db.transactions.toArray()).map((t) => t.type).sort()).toEqual(['expense', 'income']);
  });

  it('leave that income alone once the user has edited it', async () => {
    await addMake();
    await importBankNotification(arrived);
    const [tx] = await db.transactions.toArray();
    await db.transactions.update(tx.id, { note: 'แก้เอง', updatedAt: tx.createdAt + 1 });
    expect(await importSlip(own(), NOW)).toBe('skipped');
    expect((await db.transactions.toArray()).map((t) => t.type)).toEqual(['income']);
  });
});
