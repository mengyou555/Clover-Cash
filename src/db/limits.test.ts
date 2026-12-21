import { beforeEach, expect, it } from 'vitest';
import { newlyReached } from '../lib/limits';
import { createBackup, parseBackup, restoreBackup, serializeBackup } from './backup';
import { saveCategory } from './catalog';
import { db } from './db';
import { readLimits, setCategoryLimit } from './limits';
import { addTransaction } from './transactions';

const NOW = new Date(2026, 11, 22, 12).getTime(); // 10 days left with today
const day = (d: number, month = 12) => new Date(2026, month - 1, d, 9).getTime();
let food: string;
const spend = (amount: number, datetime = day(10), more = {}) => addTransaction({ type: 'expense', amount, categoryId: food, datetime, note: '', ...more });

beforeEach(async () => {
  await db.delete();
  await db.open();
  food = (await db.categories.toArray()).find((c) => c.name === 'อาหาร')!.id;
  await setCategoryLimit(food, 300_000);
});

it('counts this month only, with subcategories and entries hidden from Stats', async () => {
  const coffee = await saveCategory({ name: 'กาแฟ', icon: 'receipt', color: '#888888', kind: 'expense', parentId: food });
  await spend(100_000);
  await spend(20_000, day(11), { categoryId: coffee });
  await spend(5_000, day(12), { notExpense: true });
  await spend(999_900, day(30, 11));
  const other = (await db.categories.toArray()).find((c) => c.kind === 'expense' && c.id !== food && c.id !== coffee && !c.system)!;
  await spend(70_000, day(12), { categoryId: other.id });
  const [s, ...rest] = await readLimits(NOW);
  expect(rest).toEqual([]);
  // ฿1,750 left over 10 days.
  expect(s).toMatchObject({ limit: 300_000, spent: 125_000, left: 175_000, perDay: 17_500, percent: 41, level: 'ok' });
});

it('is near from 80%, still within at exactly the limit, and over after it', async () => {
  await spend(240_000);
  expect((await readLimits(NOW))[0]).toMatchObject({ level: 'near', percent: 80 });
  await spend(60_000);
  expect((await readLimits(NOW))[0]).toMatchObject({ level: 'near', percent: 100, left: 0, perDay: 0 });
  await spend(100);
  expect((await readLimits(NOW))[0]).toMatchObject({ level: 'over', percent: 101, left: -100, progress: 1 });
});

it('warns once per level, for new spending only', async () => {
  const start = await readLimits(NOW);
  await spend(250_000);
  const near = await readLimits(NOW);
  expect(newlyReached(start, near)?.level).toBe('near');
  await spend(10_000);
  const still = await readLimits(NOW);
  expect(newlyReached(near, still)).toBeUndefined();
  await spend(50_000);
  expect(newlyReached(still, await readLimits(NOW))?.level).toBe('over');
  await setCategoryLimit(food, 200_000);
  expect(newlyReached(still, await readLimits(NOW))).toBeUndefined();
});

it('survives editing the category and a backup, and 0 removes it', async () => {
  const c = (await db.categories.get(food))!;
  await saveCategory({ name: 'ของกิน', icon: c.icon, color: c.color, kind: 'expense' }, food);
  const file = serializeBackup(await createBackup());
  await setCategoryLimit(food, 0);
  expect(await readLimits(NOW)).toEqual([]);
  expect(await db.categories.get(food)).not.toHaveProperty('monthlyLimit');
  await restoreBackup(parseBackup(file));
  expect((await readLimits(NOW))[0]).toMatchObject({ limit: 300_000, category: { name: 'ของกิน' } });
});
