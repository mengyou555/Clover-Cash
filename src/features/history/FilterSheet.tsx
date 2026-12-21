import type { ReactNode } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import type { Account, Category, Tag, TransactionType } from '../../db/types';
import { useT, type MessageKey } from '../../i18n';
import { categoryLabel, orderCategories } from '../../lib/categories';
import type { EntryFilter } from '../../lib/historyFilter';

const TYPES: { type: TransactionType; label: MessageKey }[] = [
  { type: 'income', label: 'income' },
  { type: 'expense', label: 'expense' },
  { type: 'transfer', label: 'transfer' },
  { type: 'debt_payment', label: 'debtPayment' },
];

interface FilterSheetProps {
  open: boolean;
  filter: EntryFilter;
  onChange: (filter: EntryFilter) => void;
  onClose: () => void;
  categories: ReadonlyMap<string, Category>;
  accounts: ReadonlyMap<string, Account>;
  tags: ReadonlyMap<string, Tag>;
}

/** History filters, applied as they are tapped. Several can be chosen in each group; tapping again clears one. */
export function FilterSheet({ open, filter, onChange, onClose, categories, accounts, tags }: FilterSheetProps) {
  const t = useT();
  const flip = <T,>(list: T[] = [], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  const fitsTypes = (c: Category | undefined, types: TransactionType[] = []) => !types.length || types.some((x) => x === c?.kind);
  const toggleType = (type: TransactionType) => {
    const types = flip(filter.types, type);
    // Drop chosen categories that the new types hide, or they would silently match nothing.
    onChange({ ...filter, types, categoryIds: filter.categoryIds?.filter((id) => fitsTypes(categories.get(id), types)) });
  };
  const toggleId = (key: 'categoryIds' | 'accountIds' | 'tagIds', id: string) => onChange({ ...filter, [key]: flip(filter[key], id) });
  const shownCategories = orderCategories([...categories.values()].filter((c) =>
    !c.system && (!c.archived || filter.categoryIds?.includes(c.id)) && fitsTypes(c, filter.types)));
  const shownAccounts = [...accounts.values()].filter((a) => !a.archived || filter.accountIds?.includes(a.id)).sort((a, b) => a.order - b.order);
  const shownTags = [...tags.values()].sort((a, b) => a.order - b.order);

  const chip = (key: string, label: string, on: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 rounded-full px-4 font-semibold ${on ? 'bg-accent text-on-accent' : 'bg-surface-2 active:bg-surface-3'}`}
    >
      {label}
    </button>
  );
  const section = (title: string, chips: ReactNode[]) => chips.length > 0 && (
    <section className="mb-4">
      <h3 className="mb-2 text-sm font-semibold text-muted">{title}</h3>
      <div className="flex flex-wrap gap-2">{chips}</div>
    </section>
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('filter')}
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={() => onChange({})} className="flex-1 rounded-2xl bg-surface-2 py-3.5 font-semibold active:bg-surface-3">
            {t('clearFilter')}
          </button>
          <button type="button" onClick={onClose} className="flex-[2] rounded-2xl bg-accent py-3.5 font-bold text-on-accent active:opacity-80">
            {t('done')}
          </button>
        </div>
      }
    >
      <div className="px-2">
        {section(t('type'), TYPES.map((x) => chip(x.type, t(x.label), !!filter.types?.includes(x.type), () => toggleType(x.type))))}
        {section(t('tabAssets'), shownAccounts.map((a) => chip(a.id, t.display(a.name), !!filter.accountIds?.includes(a.id), () => toggleId('accountIds', a.id))))}
        {section(t('tags'), shownTags.map((x) => chip(x.id, x.name, !!filter.tagIds?.includes(x.id), () => toggleId('tagIds', x.id))))}
        {section(t('category'), shownCategories.map((c) => chip(c.id, categoryLabel(c, categories, t.display), !!filter.categoryIds?.includes(c.id), () => toggleId('categoryIds', c.id))))}
      </div>
    </BottomSheet>
  );
}
