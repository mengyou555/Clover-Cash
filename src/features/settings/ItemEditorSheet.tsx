import { useEffect, useState } from 'react';
import { Check, Trash2, Wallet } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { Icon, ItemAvatar } from '../../components/Icon';
import { removeAccount, removeCategory, saveAccount, saveCategory, setAccountBalance } from '../../db/catalog';
import { useSettings } from '../../db/settings';
import type { Account, Category, Satang, TransactionType } from '../../db/types';
import { useT } from '../../i18n';
import { formatBaht, satangToInput, toSatang } from '../../lib/money';
import { CATEGORY_PALETTE, NEUTRAL } from '../../lib/palette';
import { IconPicker } from './IconPicker';

export type ManageKind = Exclude<TransactionType, 'transfer' | 'debt_payment'>;
export const isAccountKind = (k: ManageKind): k is 'asset' | 'liability' => k === 'asset' || k === 'liability';

const SWATCHES = [...CATEGORY_PALETTE, NEUTRAL];
const DEFAULT_ICON: Record<ManageKind, string> = {
  expense: 'receipt', income: 'hand-coins', asset: 'piggy-bank', liability: 'credit-card',
};

/** Keeps a typed amount valid: digits, one ".", at most 2 decimals. */
function cleanAmount(raw: string): string {
  // A leading "-" is allowed: a current balance can be negative (e.g. an overdrawn account).
  const sign = raw.trim().startsWith('-') ? '-' : '';
  const [whole = '', ...rest] = raw.replace(/[^\d.]/g, '').split('.');
  const w = whole.replace(/^0+(?=\d)/, '').slice(0, 9);
  return sign + (rest.length ? `${w || '0'}.${rest.join('').slice(0, 2)}` : w);
}

interface ItemEditorSheetProps {
  open: boolean;
  kind: ManageKind;
  /** undefined = create a new item. */
  item?: Category | Account;
  categories: Category[];
  /** Next free palette slot for a new item. */
  suggestedColor: string;
  accounts: Account[];
  /** Existing accounts: the live balance, edited directly (changes are logged as adjustments). */
  currentBalance?: Satang;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** "-120.5" → −12050 (the numpad helpers are unsigned). */
const toSignedSatang = (s: string) => (s.startsWith('-') ? -toSatang(s.slice(1)) : toSatang(s));

export function ItemEditorSheet({ open, kind, item, categories, suggestedColor, accounts, currentBalance, onClose, onDone }: ItemEditorSheetProps) {
  const t = useT();
  const { hiddenBalanceAccountIds } = useSettings();
  const accountKind = isAccountKind(kind);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('');
  const [linkedId, setLinkedId] = useState<string>();
  const [parentId, setParentId] = useState<string>();
  const [countExpense, setCountExpense] = useState(true);
  const [opening, setOpening] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset the form whenever the sheet opens for a (new) item.
  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setIcon(item?.icon ?? DEFAULT_ICON[kind]);
    setColor(item?.color ?? suggestedColor);
    setLinkedId(item && 'defaultAccountId' in item ? item.defaultAccountId : undefined);
    setParentId(item && !('openingBalance' in item) ? item.parentId : undefined);
    setCountExpense(!(item && 'notExpense' in item && item.notExpense));
    // Existing account: start from its CURRENT balance. New account: starting balance (empty).
    const start = item && 'openingBalance' in item ? (currentBalance ?? item.openingBalance) : 0;
    setOpening(start ? `${start < 0 ? '-' : ''}${satangToInput(Math.abs(start))}` : '');
    setConfirmDelete(false);
    // currentBalance is deliberately read only when the sheet opens, not on every live update.
  }, [open, item, kind, suggestedColor]);

  const isExistingAccount = accountKind && !!item;
  const categoryHasChildren = !accountKind && !!item && categories.some((category) => category.parentId === item.id);
  const parentOptions = categories.filter(
    (category) => (!category.archived || category.id === parentId)
      && !category.system && !category.parentId && category.id !== item?.id,
  ).sort((a, b) => a.order - b.order);

  // The delete confirmation expires so a stray second tap later can't delete.
  useEffect(() => {
    if (!confirmDelete) return;
    const id = setTimeout(() => setConfirmDelete(false), 3000);
    return () => clearTimeout(id);
  }, [confirmDelete]);

  const canSave = name.trim().length > 0;

  const save = async () => {
    if (!canSave) return;
    let adjusted = 0;
    if (isExistingAccount && item && 'openingBalance' in item) {
      // The starting balance stays as it was; the change is logged as a 'แก้ไขจำนวนเงิน' entry.
      await saveAccount({ name, icon, color, kind, openingBalance: item.openingBalance }, item.id);
      adjusted = await setAccountBalance(item.id, toSignedSatang(opening));
    } else if (accountKind) {
      await saveAccount({ name, icon, color, kind, openingBalance: toSignedSatang(opening) });
    } else {
      await saveCategory({
        name, icon, color, kind, parentId, defaultAccountId: kind === 'expense' ? linkedId : undefined,
        notExpense: kind === 'expense' && !countExpense,
      }, item?.id);
    }
    const base = item ? t('itemSaved', { name: name.trim() }) : t('itemAdded', { name: name.trim() });
    onDone(adjusted ? `${base} · ${t('balanceAdjusted', { amount: formatBaht(adjusted, { signed: true }) })}` : base);
  };

  const remove = async () => {
    if (!item) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const result = accountKind ? await removeAccount(item.id) : await removeCategory(item.id);
    onDone(result === 'deleted' ? t('itemDeleted', { name: t.display(item.name) }) : t('itemArchived', { name: t.display(item.name) }));
  };

  const linkable = accounts.filter((a) => !a.archived);

  return (
    <BottomSheet open={open} onClose={onClose} title={item ? t('edit') : t('addNew')}>
      <div className="space-y-5 px-2">
        {/* Preview + name */}
        <div className="flex items-center gap-3">
          <ItemAvatar icon={icon} color={color} size={56} />
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            placeholder={t('name')}
            aria-label={t('name')}
            maxLength={40}
            className="min-w-0 flex-1 rounded-xl bg-surface-2 px-4 py-3 text-lg font-semibold outline-none placeholder:text-muted/60 focus:ring-2 focus:ring-accent"
          />
        </div>

        {/* Balance (accounts only): current balance when editing, starting balance when new */}
        {accountKind && (
          <label className="block">
            <span className="text-sm text-muted">
              {isExistingAccount ? t('currentBalance') : kind === 'liability' ? t('startDebt') : t('startBalance')}
            </span>
            <div className="mt-1 flex items-center gap-2 rounded-xl bg-surface-2 px-4 py-3 focus-within:ring-2 focus-within:ring-accent">
              <span className="text-muted">฿</span>
              <input
                type={isExistingAccount && item && item.kind === 'asset' && hiddenBalanceAccountIds.includes(item.id) ? 'password' : 'text'}
                value={opening}
                onChange={(e) => setOpening(cleanAmount(e.target.value))}
                inputMode="decimal"
                placeholder="0"
                aria-label={isExistingAccount ? t('currentBalance') : t('startBalance')}
                className="w-full bg-transparent text-lg font-semibold tabular-nums outline-none placeholder:text-muted/60"
              />
            </div>
          </label>
        )}

        {/* Auto-link (expense categories only) */}
        {kind === 'expense' && linkable.length > 0 && (
          <div>
            <span className="flex items-center gap-1.5 text-sm text-muted"><Wallet size={14} /> {t('autoLink')}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {[undefined, ...linkable].map((a) => {
                const on = linkedId === a?.id;
                return (
                  <button
                    key={a?.id ?? 'none'}
                    type="button"
                    onClick={() => setLinkedId(a?.id)}
                    aria-pressed={on}
                    className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}
                  >
                    {a && <Icon name={a.icon} size={16} />}
                    {a ? t.display(a.name) : t('noLink')}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Count as expense (expense categories): applies to every entry in this category */}
        {kind === 'expense' && (
          <button
            type="button"
            role="checkbox"
            aria-checked={countExpense}
            onClick={() => setCountExpense((c) => !c)}
            className="flex w-full items-center gap-3 text-left"
          >
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${countExpense ? 'border-accent bg-accent text-on-accent' : 'border-muted'}`}>
              {countExpense && <Check size={14} strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t('topUpCount')}</span>
              <span className="block text-sm text-muted">{t('countExpenseHint')}</span>
            </span>
          </button>
        )}

        {!accountKind && !categoryHasChildren && (
          <div>
            <span className="text-sm text-muted">{t('parentCategory')}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setParentId(undefined)}
                aria-pressed={!parentId}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${!parentId ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}
              >
                {t('noParentCategory')}
              </button>
              {parentOptions.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setParentId(category.id)}
                  aria-pressed={parentId === category.id}
                  className={`rounded-full px-3 py-1.5 text-sm font-semibold ${parentId === category.id ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}
                >
                  {t.display(category.name)}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">{t('subcategoryHint')}</p>
          </div>
        )}

        {/* Colour */}
        <div className="flex flex-wrap gap-2.5">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={c}
              aria-pressed={c === color}
              className="flex h-9 w-9 items-center justify-center rounded-full transition active:scale-90"
              style={{ backgroundColor: c }}
            >
              {c === color && <Check size={18} strokeWidth={3} className="text-white" />}
            </button>
          ))}
        </div>

        <IconPicker value={icon} color={color} onChange={setIcon} />

        {/* Actions */}
        <div className="flex gap-2 pt-1">
          {item && (
            <button
              type="button"
              onClick={remove}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 font-semibold transition ${confirmDelete ? 'flex-1 bg-expense text-white' : 'bg-surface-2 text-expense'}`}
            >
              <Trash2 size={18} />
              {confirmDelete && t('tapAgainDelete')}
            </button>
          )}
          {!confirmDelete && (
            <button
              type="button"
              onClick={save}
              disabled={!canSave}
              className="flex-1 rounded-xl bg-accent py-3 font-bold text-on-accent transition active:scale-[0.98] disabled:opacity-30"
            >
              {t('save')}
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
