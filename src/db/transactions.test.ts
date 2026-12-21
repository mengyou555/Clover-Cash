import { beforeEach, describe, expect, it } from 'vitest';
import { saveAccount } from './catalog';
import { db } from './db';
import { addTransaction, deleteTransaction, getAccountBalance, purgeTrash, restoreTransaction, setTransactionTime, TRASH_DAYS, updateTransaction } from './transactions';

async function setup() {
  const loan = (await db.accounts.where('kind').equals('liability').first())!;
  const loanCat = (await db.categories.toArray()).find((c) => c.name === 'ผ่อนรถ')!;
  const fuel = (await db.categories.toArray()).find((c) => c.name === 'น้ำมัน')!;
  // Rider starts with ฿10,000 owed on the motorbike.
  await db.accounts.update(loan.id, { openingBalance: 1_000_000 });
  return { loan, loanCat, fuel };
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('linked account auto-correction', () => {
  it('a linked expense pays the loan down', async () => {
    const { loan, loanCat } = await setup();
    await addTransaction({ type: 'expense', amount: 50000, categoryId: loanCat.id, accountId: loan.id, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(loan.id)).toBe(950000);
  });

  it('editing the amount corrects the balance', async () => {
    const { loan, loanCat } = await setup();
    const id = await addTransaction({ type: 'expense', amount: 50000, categoryId: loanCat.id, accountId: loan.id, datetime: Date.now(), note: '' });
    await updateTransaction(id, { type: 'expense', amount: 80000, categoryId: loanCat.id, accountId: loan.id, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(loan.id)).toBe(920000);
  });

  it('unlinking or re-categorising removes the effect', async () => {
    const { loan, loanCat, fuel } = await setup();
    const id = await addTransaction({ type: 'expense', amount: 50000, categoryId: loanCat.id, accountId: loan.id, datetime: Date.now(), note: '' });
    await updateTransaction(id, { type: 'expense', amount: 50000, categoryId: fuel.id, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(loan.id)).toBe(1_000_000);
    expect((await db.transactions.get(id))?.accountId).toBeUndefined();
  });

  it('delete restores the balance and undo brings it back', async () => {
    const { loan, loanCat } = await setup();
    const id = await addTransaction({ type: 'expense', amount: 50000, categoryId: loanCat.id, accountId: loan.id, datetime: Date.now(), note: '' });
    const deleted = await deleteTransaction(id);
    expect(await getAccountBalance(loan.id)).toBe(1_000_000);
    await restoreTransaction(deleted!);
    expect(await getAccountBalance(loan.id)).toBe(950000);
  });

  it('balance-only liability entries move by direction', async () => {
    const { loan } = await setup();
    await addTransaction({ type: 'liability', amount: 200000, accountId: loan.id, direction: 'increase', datetime: Date.now(), note: '' });
    await addTransaction({ type: 'liability', amount: 50000, accountId: loan.id, direction: 'decrease', datetime: Date.now(), note: '' });
    expect(await getAccountBalance(loan.id)).toBe(1_150_000);
  });

  it('paying an expense with cash lowers cash; income into cash raises it', async () => {
    const { fuel } = await setup();
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    await db.accounts.update(cashId, { openingBalance: 100000 });
    await addTransaction({ type: 'expense', amount: 12000, categoryId: fuel.id, paymentAccountId: cashId, datetime: Date.now(), note: '' });
    const ride = (await db.categories.toArray()).find((c) => c.name === 'ค่ารอบ')!;
    await addTransaction({ type: 'income', amount: 8500, categoryId: ride.id, paymentAccountId: cashId, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(cashId)).toBe(100000 - 12000 + 8500);
  });

  it('paying with a credit card adds to that liability', async () => {
    const { fuel } = await setup();
    const card = await saveAccount({ name: 'บัตรเครดิต', icon: 'credit-card', color: '#000', kind: 'liability', openingBalance: 0 });
    await addTransaction({ type: 'expense', amount: 12000, categoryId: fuel.id, paymentAccountId: card, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(card)).toBe(12000);
  });

  it('keeps tips as part of the received total and rejects tips larger than the total', async () => {
    const ride = (await db.categories.toArray()).find((c) => c.name === 'ค่ารอบ')!;
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    const id = await addTransaction({
      type: 'income', amount: 10_000, tipAmount: 700, categoryId: ride.id,
      paymentAccountId: bank.id, datetime: Date.now(), note: '',
    });
    expect(await db.transactions.get(id)).toMatchObject({ amount: 10_000, tipAmount: 700 });
    expect(await getAccountBalance(bank.id)).toBe(10_000);
    const noTipId = await addTransaction({
      type: 'income', amount: 5_000, tipAmount: 0, categoryId: ride.id,
      paymentAccountId: bank.id, datetime: Date.now(), note: '',
    });
    expect(await db.transactions.get(noTipId)).not.toHaveProperty('tipAmount');
    await expect(addTransaction({
      type: 'income', amount: 100, tipAmount: 101, categoryId: ride.id, datetime: Date.now(), note: '',
    })).rejects.toThrow();
  });

  it('a loan payment made in cash lowers both cash and the loan', async () => {
    const { loan, loanCat } = await setup();
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    await db.accounts.update(cashId, { openingBalance: 100000 });
    await addTransaction({ type: 'expense', amount: 50000, categoryId: loanCat.id, accountId: loan.id, paymentAccountId: cashId, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(cashId)).toBe(50000);
    expect(await getAccountBalance(loan.id)).toBe(950000);
  });

  it('changing the payment method moves the amount between accounts', async () => {
    const { fuel } = await setup();
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    const card = await saveAccount({ name: 'บัตรเครดิต', icon: 'credit-card', color: '#000', kind: 'liability', openingBalance: 0 });
    const id = await addTransaction({ type: 'expense', amount: 12000, categoryId: fuel.id, paymentAccountId: cashId, datetime: Date.now(), note: '' });
    await updateTransaction(id, { type: 'expense', amount: 12000, categoryId: fuel.id, paymentAccountId: card, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(cashId)).toBe(0);
    expect(await getAccountBalance(card)).toBe(12000);
  });

  it('edits keep createdAt and recurringId', async () => {
    const { fuel } = await setup();
    const id = await addTransaction({ type: 'expense', amount: 100, categoryId: fuel.id, datetime: 1, note: '', recurringId: 'r1' });
    const before = await db.transactions.get(id);
    await updateTransaction(id, { type: 'expense', amount: 200, categoryId: fuel.id, datetime: 1, note: 'x' });
    const after = await db.transactions.get(id);
    expect(after?.createdAt).toBe(before?.createdAt);
    expect(after?.recurringId).toBe('r1');
  });

  it('setTransactionTime moves only the date/time', async () => {
    const { fuel } = await setup();
    const id = await addTransaction({ type: 'expense', amount: 100, categoryId: fuel.id, datetime: 1, note: 'n', recurringId: 'r1' });
    await setTransactionTime(id, 5000);
    const after = await db.transactions.get(id);
    expect(after).toMatchObject({ datetime: 5000, amount: 100, note: 'n', recurringId: 'r1' });
    await expect(setTransactionTime('missing', 1)).rejects.toThrow();
  });
});

describe('transfers', () => {
  it('moves money from cash into a savings account', async () => {
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    await db.accounts.update(cashId, { openingBalance: 100000 });
    const bank = await saveAccount({ name: 'ธนาคาร', icon: 'landmark', color: '#000', kind: 'asset', openingBalance: 0 });
    await addTransaction({ type: 'transfer', amount: 30000, paymentAccountId: cashId, accountId: bank, datetime: Date.now(), note: '' });
    expect(await getAccountBalance(cashId)).toBe(70000);
    expect(await getAccountBalance(bank)).toBe(30000);
  });

  it('rejects a transfer without both accounts, to itself, or with a category', async () => {
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    const { fuel } = await setup();
    const base = { type: 'transfer' as const, amount: 100, datetime: 1, note: '' };
    await expect(addTransaction({ ...base, paymentAccountId: cashId })).rejects.toThrow();
    await expect(addTransaction({ ...base, paymentAccountId: cashId, accountId: cashId })).rejects.toThrow();
    const bank = await saveAccount({ name: 'ธนาคาร', icon: 'landmark', color: '#000', kind: 'asset', openingBalance: 0 });
    await expect(addTransaction({ ...base, paymentAccountId: cashId, accountId: bank, categoryId: fuel.id })).rejects.toThrow();
  });
});

describe('debt payments', () => {
  it('reduces cash by the total and liability by principal only', async () => {
    const { loan, fuel } = await setup();
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    await db.accounts.update(cashId, { openingBalance: 100_000 });
    await addTransaction({
      type: 'debt_payment', amount: 30_000, principalAmount: 25_000, interestAmount: 5_000,
      accountId: loan.id, paymentAccountId: cashId, categoryId: fuel.id, datetime: Date.now(), note: '',
    });
    expect(await getAccountBalance(cashId)).toBe(70_000);
    expect(await getAccountBalance(loan.id)).toBe(975_000);
  });

  it('rejects mismatched splits and accounts of the wrong kind', async () => {
    const { loan, fuel } = await setup();
    const cashId = (await db.settings.get('cashAccountId'))!.value as string;
    const base = {
      type: 'debt_payment' as const, amount: 30_000, principalAmount: 25_000, interestAmount: 5_000,
      accountId: loan.id, paymentAccountId: cashId, categoryId: fuel.id, datetime: Date.now(), note: '',
    };
    await expect(addTransaction({ ...base, principalAmount: 20_000 })).rejects.toThrow();
    await expect(addTransaction({ ...base, accountId: cashId })).rejects.toThrow();
    await expect(addTransaction({ ...base, paymentAccountId: loan.id })).rejects.toThrow();
    await expect(addTransaction({ ...base, categoryId: undefined })).rejects.toThrow();
  });
});

describe('self-linked entries', () => {
  it('drop a link to the account that paid, so the money is not put straight back', async () => {
    const { db } = await import('./db');
    const { addTransaction, getAccountBalance } = await import('./transactions');
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    const cat = (await db.categories.toArray()).find((c) => c.kind === 'expense')!;
    const before = await getAccountBalance(bank.id);
    const id = await addTransaction({ type: 'expense', amount: 1000, categoryId: cat.id, accountId: bank.id, paymentAccountId: bank.id, datetime: 1, note: '' });
    expect((await db.transactions.get(id))?.accountId).toBeUndefined();
    expect(await getAccountBalance(bank.id)).toBe(before! - 1000);
  });
});

describe('trash', () => {
  it('a deleted entry waits in the trash and restores from there', async () => {
    const { fuel } = await setup();
    const id = await addTransaction({ type: 'expense', amount: 5000, categoryId: fuel.id, datetime: 1000, note: '' });
    const deleted = await deleteTransaction(id, 50_000);
    expect(await db.trash.get(id)).toMatchObject({ deletedAt: 50_000, tx: { amount: 5000 } });
    await restoreTransaction(deleted!);
    expect(await db.transactions.get(id)).toBeDefined();
    expect(await db.trash.count()).toBe(0);
  });
  it('purges entries older than the trash period', async () => {
    const { fuel } = await setup();
    const day = 86_400_000;
    const a = await addTransaction({ type: 'expense', amount: 100, categoryId: fuel.id, datetime: 1, note: '' });
    const b = await addTransaction({ type: 'expense', amount: 200, categoryId: fuel.id, datetime: 1, note: '' });
    await deleteTransaction(a, 0);
    await deleteTransaction(b, (TRASH_DAYS - 1) * day);
    expect(await purgeTrash(TRASH_DAYS * day + 1)).toBe(1);
    expect((await db.trash.toArray()).map((x) => x.id)).toEqual([b]);
  });
});
