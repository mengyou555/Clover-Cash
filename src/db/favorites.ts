import { uuid } from '../lib/uuid';
import { db } from './db';
import type { Account, Category, Favorite, FavoriteTemplate } from './types';

const stored = async (): Promise<Favorite[]> => {
  const value = (await db.settings.get('favorites'))?.value;
  return Array.isArray(value) ? (value as Favorite[]) : [];
};

/** What makes two favourites the same entry. */
const signature = (f: FavoriteTemplate) => JSON.stringify([
  f.type, f.amount, f.categoryId ?? '', f.accountId ?? '', f.paymentAccountId ?? '', f.direction ?? '',
  f.principalAmount ?? 0, f.interestAmount ?? 0, f.note.trim(), [...(f.tagIds ?? [])].sort(),
]);

/** The pinned favourite that is the very same entry, if any. */
export const findFavorite = (list: readonly Favorite[], template: FavoriteTemplate): Favorite | undefined =>
  list.find((f) => signature(f) === signature(template));

/** Pins an entry, newest first. False when the very same one is already pinned. */
export function addFavorite(template: FavoriteTemplate): Promise<boolean> {
  return db.transaction('rw', db.settings, async () => {
    const list = await stored();
    if (findFavorite(list, template)) return false;
    await db.settings.put({ key: 'favorites', value: [{ ...template, id: uuid() }, ...list] });
    return true;
  });
}

export function removeFavorite(id: string): Promise<void> {
  return db.transaction('rw', db.settings, async () => {
    await db.settings.put({ key: 'favorites', value: (await stored()).filter((f) => f.id !== id) });
  });
}

/** False once its category or one of its accounts was removed: it can then only be deleted. */
export function favoriteUsable(f: FavoriteTemplate, categories: ReadonlyMap<string, Category>, accounts: ReadonlyMap<string, Account>): boolean {
  const active = (id: string | undefined, map: ReadonlyMap<string, { archived: boolean }>) => !id || map.get(id)?.archived === false;
  return active(f.categoryId, categories) && active(f.accountId, accounts) && active(f.paymentAccountId, accounts);
}
