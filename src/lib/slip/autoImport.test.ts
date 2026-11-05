import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/db';
import { addTransaction } from '../../db/transactions';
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
  it('are money into K PLUS: income in รายรับจากลูกค้า, into the bank account', async () => {
    expect(await importSlip(reading('0463025O9A33251LRDYC', '30 nF รอดบน', 10), NOW)).toBe('saved');
    const tx = (await db.transactions.toArray())[0];
    const cat = await db.categories.get(tx.categoryId!);
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    expect(cat?.name).toBe('รายรับจากลูกค้า');
    expect(tx).toMatchObject({ type: 'income', amount: 10, paymentAccountId: bank.id });
  });
});
