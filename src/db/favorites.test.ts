import { beforeEach, describe, expect, it } from 'vitest';
import { createBackup, parseBackup, restoreBackup, serializeBackup } from './backup';
import { db } from './db';
import { addFavorite, favoriteUsable, findFavorite, removeFavorite } from './favorites';
import type { Account, Category, Favorite, FavoriteTemplate } from './types';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

const lunch: FavoriteTemplate = { type: 'expense', amount: 6000, categoryId: 'food', paymentAccountId: 'cash', note: 'ข้าวไข่ดาว', tagIds: [] };
const list = async () => ((await db.settings.get('favorites'))?.value ?? []) as Favorite[];

describe('favourites', () => {
  it('adds newest first, refuses an exact repeat, and removes', async () => {
    expect(await addFavorite(lunch)).toBe(true);
    expect(await addFavorite({ ...lunch, note: ' ข้าวไข่ดาว ', tagIds: undefined })).toBe(false);
    expect(await addFavorite({ ...lunch, note: 'น้ำมะนาว', amount: 2000 })).toBe(true);
    expect((await list()).map((f) => f.note)).toEqual(['น้ำมะนาว', 'ข้าวไข่ดาว']);
    await removeFavorite((await list())[0].id);
    expect((await list()).map((f) => f.note)).toEqual(['ข้าวไข่ดาว']);
  });

  it('finds the pinned copy of an entry, but not after its amount or note changes', async () => {
    await addFavorite(lunch);
    expect(findFavorite(await list(), { ...lunch })?.id).toBe((await list())[0].id);
    expect(findFavorite(await list(), { ...lunch, amount: 6500 })).toBeUndefined();
    expect(findFavorite(await list(), { ...lunch, note: 'อื่น' })).toBeUndefined();
  });

  it('keeps both when two are added at once', async () => {
    await Promise.all([addFavorite(lunch), addFavorite({ ...lunch, amount: 7000 })]);
    expect(await list()).toHaveLength(2);
  });

  it('survives backup and restore', async () => {
    await addFavorite(lunch);
    const file = parseBackup(serializeBackup(await createBackup()));
    await removeFavorite((await list())[0].id);
    await restoreBackup(file);
    expect(await list()).toMatchObject([lunch]);
  });

  it('is unusable once its category or account is archived or gone', () => {
    const food = new Map([['food', { archived: false } as Category]]);
    const cash = new Map([['cash', { archived: false } as Account]]);
    expect(favoriteUsable(lunch, food, cash)).toBe(true);
    expect(favoriteUsable(lunch, new Map(), cash)).toBe(false);
    expect(favoriteUsable(lunch, food, new Map([['cash', { archived: true } as Account]]))).toBe(false);
  });
});
