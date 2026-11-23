import { beforeEach, describe, expect, it } from 'vitest';
import { removeAccount, removeCategory, removeTag, reorder, saveAccount, saveCategory, saveTag, setAccountBalance } from './catalog';
import { db } from './db';
import { addTransaction, getAccountBalance } from './transactions';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const expenseIds = async () =>
  (await db.categories.where('kind').equals('expense').sortBy('order')).filter((c) => !c.system).map((c) => c.id);

describe('catalog', () => {
  it('adds new categories at the end of their list', async () => {
    const before = await expenseIds();
    const id = await saveCategory({ name: '  ค่าน้ำ  ', icon: 'water', color: '#3987e5', kind: 'expense' });
    const cat = await db.categories.get(id);
    expect(cat?.name).toBe('ค่าน้ำ');
    expect(cat?.order).toBe(before.length);
  });

  it('rejects empty names', async () => {
    await expect(saveCategory({ name: '   ', icon: 'water', color: '#000', kind: 'expense' })).rejects.toThrow();
  });

  it('editing can clear the auto-link', async () => {
    const loanCat = (await db.categories.toArray()).find((c) => c.name === 'ผ่อนรถ')!;
    await saveCategory({ name: loanCat.name, icon: loanCat.icon, color: loanCat.color, kind: 'expense' }, loanCat.id);
    expect((await db.categories.get(loanCat.id))?.defaultAccountId).toBeUndefined();
  });

  it('creates one-level subcategories and rejects invalid parent relationships', async () => {
    const parentId = await saveCategory({ name: 'มื้ออาหาร', icon: 'utensils', color: '#ff984a', kind: 'expense' });
    const childId = await saveCategory({
      name: 'ของว่าง', icon: 'cookie', color: '#ffd53f', kind: 'expense', parentId,
    });
    const child = (await db.categories.get(childId))!;
    expect(child.parentId).toBe(parentId);
    await expect(saveCategory({
      name: 'ซ้อนอีกชั้น', icon: 'cookie', color: '#ffd53f', kind: 'expense', parentId: childId,
    })).rejects.toThrow('invalid parent category');
    await expect(saveCategory({
      name: 'หมวดรายรับ', icon: 'wallet', color: '#4f91e8', kind: 'income', parentId,
    })).rejects.toThrow('invalid parent category');
    await expect(saveCategory({
      name: 'มื้ออาหาร', icon: 'utensils', color: '#ff984a', kind: 'expense', parentId: childId,
    }, parentId)).rejects.toThrow('cannot become a subcategory');
    expect(await removeCategory(parentId)).toBe('archived');
    expect((await db.categories.get(parentId))?.archived).toBe(true);
    expect((await db.categories.get(childId))?.archived).toBe(false);
    await saveCategory({ ...child, name: 'ของว่างใหม่' }, childId);
    expect(await db.categories.get(childId)).toMatchObject({ name: 'ของว่างใหม่', parentId });
  });

  it('deletes unused categories but archives used ones', async () => {
    const [a, b] = await expenseIds();
    await addTransaction({ type: 'expense', amount: 100, categoryId: b, datetime: Date.now(), note: '' });
    expect(await removeCategory(a)).toBe('deleted');
    expect(await db.categories.get(a)).toBeUndefined();
    expect(await removeCategory(b)).toBe('archived');
    expect((await db.categories.get(b))?.archived).toBe(true);
  });

  it('removing an account unlinks categories pointing at it', async () => {
    const loan = (await db.accounts.where('kind').equals('liability').first())!;
    expect(await removeAccount(loan.id)).toBe('deleted');
    const linked = (await db.categories.toArray()).filter((c) => c.defaultAccountId === loan.id);
    expect(linked).toHaveLength(0);
  });

  it('starting balance flows into the computed balance', async () => {
    const id = await saveAccount({ name: 'ผ่อนรถใหม่', icon: 'motorbike', color: '#e66767', kind: 'liability', openingBalance: 3_000_000 });
    expect(await getAccountBalance(id)).toBe(3_000_000);
  });

  it('editing a balance logs the difference in the hidden system category', async () => {
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    await db.accounts.update(bank.id, { openingBalance: 30000 }); // ฿300
    expect(await setAccountBalance(bank.id, 20000)).toBe(-10000); // → ฿200
    expect(await getAccountBalance(bank.id)).toBe(20000);
    const [adj] = await db.transactions.where('accountId').equals(bank.id).toArray();
    expect(adj).toMatchObject({ type: 'asset', direction: 'decrease', amount: 10000, categoryId: 'system-balance-adjustment' });
    const cat = await db.categories.get(adj.categoryId!);
    expect(cat).toMatchObject({ name: 'แก้ไขจำนวนเงิน', system: true });
  });

  it('balance adjustments never count as income or expense', async () => {
    const bank = (await db.accounts.toArray()).find((a) => a.name === 'บัญชีธนาคาร')!;
    await setAccountBalance(bank.id, 500000);
    expect(await db.transactions.where('type').anyOf('income', 'expense').count()).toBe(0);
  });

  it('setting the same balance logs nothing; liabilities work too', async () => {
    const loan = (await db.accounts.where('kind').equals('liability').first())!;
    expect(await setAccountBalance(loan.id, 0)).toBe(0);
    expect(await setAccountBalance(loan.id, 3_000_000)).toBe(3_000_000);
    expect(await getAccountBalance(loan.id)).toBe(3_000_000);
  });

  it('the system category cannot be deleted', async () => {
    await expect(removeCategory('system-balance-adjustment')).rejects.toThrow();
  });

  it('reorder persists the given sequence', async () => {
    const ids = await expenseIds();
    const reversed = [...ids].reverse();
    await reorder('categories', reversed);
    expect(await expenseIds()).toEqual(reversed);
  });

  it('creates, renames, and removes tags while cleaning transaction references', async () => {
    const [first, second] = await Promise.all([saveTag('Work'), saveTag('Personal')]);
    const fuel = (await db.categories.toArray()).find((c) => c.name === 'น้ำมัน')!;
    const txId = await addTransaction({
      type: 'expense', amount: 100, categoryId: fuel.id, tagIds: [first, second], datetime: Date.now(), note: '',
    });
    await expect(saveTag(' work ')).rejects.toThrow('tag already exists');
    await saveTag('Work errands', first);
    expect(await db.tags.get(first)).toMatchObject({ name: 'Work errands' });
    await removeTag(first);
    expect(await db.transactions.get(txId)).toMatchObject({ tagIds: [second] });
    await removeTag(second);
    expect(await db.transactions.get(txId)).not.toHaveProperty('tagIds');
  });
});

describe('count as expense (category)', () => {
  it('unticking marks every entry in the category, and ticking clears it again', async () => {
    const { saveCategory } = await import('./catalog');
    const { addTransaction } = await import('./transactions');
    const fuel = (await db.categories.toArray()).find((c) => c.name === 'น้ำมัน')!;
    const id = await addTransaction({ type: 'expense', amount: 100, categoryId: fuel.id, datetime: 1, note: '' });
    await saveCategory({ ...fuel, notExpense: true }, fuel.id);
    expect((await db.transactions.get(id))?.notExpense).toBe(true);
    expect((await db.categories.get(fuel.id))?.notExpense).toBe(true);
    await saveCategory({ ...fuel, notExpense: false }, fuel.id);
    expect((await db.transactions.get(id))?.notExpense).toBeUndefined();
    expect((await db.categories.get(fuel.id))?.notExpense).toBeUndefined();
  });
});
