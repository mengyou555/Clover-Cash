import { Plus, Star, Trash2 } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { ItemAvatar } from '../../components/Icon';
import { favoriteUsable } from '../../db/favorites';
import type { Account, Category, Favorite } from '../../db/types';
import { useT } from '../../i18n';
import { categoryLabel } from '../../lib/categories';
import { formatBaht } from '../../lib/money';

interface FavoritesSheetProps {
  open: boolean;
  favorites: Favorite[];
  categories: ReadonlyMap<string, Category>;
  accounts: ReadonlyMap<string, Account>;
  /** Fills the form; the user still presses Save. */
  onPick: (favorite: Favorite) => void;
  onRemove: (favorite: Favorite) => void;
  /** Undefined while the form is not complete enough to pin. */
  onAdd?: () => void;
  onClose: () => void;
}

/** Entries the user pinned, with their notes: tap one to fill the form. */
export function FavoritesSheet({ open, favorites, categories, accounts, onPick, onRemove, onAdd, onClose }: FavoritesSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('favorites')}
      footer={(
        <>
          {!onAdd && <p className="pb-2 text-center text-sm text-muted">{t('favoriteAddHint')}</p>}
          <button
            type="button"
            onClick={onAdd}
            disabled={!onAdd}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3 font-bold text-on-accent active:scale-[0.98] disabled:opacity-40"
          >
            <Plus size={20} />
            {t('favoriteAdd')}
          </button>
        </>
      )}
    >
      {favorites.length ? (
        <ul className="space-y-1">
          {favorites.map((f) => {
            const category = f.categoryId ? categories.get(f.categoryId) : undefined;
            const account = f.accountId ? accounts.get(f.accountId) : undefined;
            const payment = f.paymentAccountId ? accounts.get(f.paymentAccountId) : undefined;
            // Income/expense are known by their category, everything else by the account it goes to.
            const item = f.type === 'income' || f.type === 'expense' ? category : account;
            const name = item === category ? categoryLabel(category, categories, t.display) : t.display(item?.name);
            const usable = favoriteUsable(f, categories, accounts);
            const details = [f.note && name, payment && t.display(payment.name), !usable && t('favoriteUnusable')].filter(Boolean).join(' · ');
            return (
              <li key={f.id} className="flex items-center">
                <button
                  type="button"
                  disabled={!usable}
                  onClick={() => onPick(f)}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left active:bg-surface-2 disabled:opacity-50"
                >
                  <ItemAvatar icon={item?.icon ?? 'receipt'} color={item?.color} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{f.note || name}</span>
                    <span className="block truncate text-xs text-muted">{details}</span>
                  </span>
                  <span className={`shrink-0 font-semibold tabular-nums ${f.type === 'income' ? 'text-income' : f.type === 'transfer' ? 'text-asset' : 'text-expense'}`}>
                    {formatBaht(f.amount)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(f)}
                  aria-label={t('favoriteRemove', { name: f.note || name })}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-surface-2"
                >
                  <Trash2 size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-muted">
          <Star size={36} strokeWidth={1.5} />
          {t('favoritesEmpty')}
        </div>
      )}
    </BottomSheet>
  );
}
