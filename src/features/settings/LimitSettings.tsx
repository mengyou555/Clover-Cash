import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { LimitRow } from '../../components/LimitRow';
import { AmountField } from '../../components/numpad/AmountField';
import { setCategoryLimit, useLimits } from '../../db/limits';
import { useCategoryTransactions, useDayStart, useLookups } from '../../db/queries';
import type { Category } from '../../db/types';
import { useT } from '../../i18n';
import { categoryLabel, orderCategories } from '../../lib/categories';
import { startOfMonth } from '../../lib/datetime';
import { hasLimit, spentIn } from '../../lib/limits';
import { formatBaht, satangToInput, toSatang } from '../../lib/money';
import { PickerSheet } from '../entry/PickerSheet';
import { Group } from './SettingsRows';

/** Settings → ขีดจำกัดรายจ่าย: how much may be spent per category each month. */
export function LimitSettings() {
  const t = useT();
  const limits = useLimits(useDayStart());
  const { categories } = useLookups();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Category>();
  const [open, setOpen] = useState(false);

  const items = useMemo(
    () => orderCategories([...categories.values()].filter((c) => c.kind === 'expense' && !c.archived && !c.system && !hasLimit(c)))
      .map((c) => {
        const parent = c.parentId ? categories.get(c.parentId) : undefined;
        return parent ? { ...c, parentName: t.display(parent.name) } : c;
      }),
    [categories, t],
  );
  const edit = (category: Category) => {
    setEditing(category);
    setOpen(true);
  };

  return (
    <>
      <p className="mt-4 px-1 text-sm text-muted">{t('limitsHint')}</p>
      {!!limits?.length && (
        <section className="mt-3 divide-y divide-surface-2 rounded-2xl bg-surface px-4">
          {limits.map((s) => <LimitRow key={s.category.id} status={s} onClick={() => edit(s.category)} />)}
        </section>
      )}
      <Group>
        <button type="button" onClick={() => setPicking(true)} className="flex min-h-12 w-full items-center gap-3 px-4 py-3.5 text-left font-semibold text-accent active:bg-surface-2">
          <Plus size={20} />
          {t('limitAdd')}
        </button>
      </Group>
      <PickerSheet
        open={picking}
        title={t('limitPick')}
        items={items}
        onSelect={(item) => {
          setPicking(false);
          const category = categories.get(item.id);
          if (category) edit(category);
        }}
        onClose={() => setPicking(false)}
      />
      {editing && <LimitSheet key={editing.id} category={editing} open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

function LimitSheet({ category, open, onClose }: { category: Category; open: boolean; onClose: () => void }) {
  const t = useT();
  const { categories } = useLookups();
  const dayStart = useDayStart();
  const current = categories.get(category.id)?.monthlyLimit ?? 0;
  const [value, setValue] = useState(() => (category.monthlyLimit ? satangToInput(category.monthlyLimit) : ''));
  const [wasOpen, setWasOpen] = useState(open);
  // Start from the saved limit each time the sheet opens.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setValue(current ? satangToInput(current) : '');
  }
  const txs = useCategoryTransactions(category.id, startOfMonth(dayStart), startOfMonth(dayStart, 1));
  const amount = toSatang(value);
  const save = async (limit: number) => {
    await setCategoryLimit(category.id, limit);
    onClose();
  };
  return (
    <BottomSheet open={open} onClose={onClose} title={t('limitTitle', { name: categoryLabel(category, categories, t.display) })}>
      <div className="px-2">
        <p className="text-sm text-muted">{t('limitSpentSoFar', { amount: formatBaht(spentIn(category.id, txs ?? [], categories)) })}</p>
        {open && <AmountField value={value} onChange={setValue} onSubmit={() => amount > 0 && save(amount)} colorClass="text-accent" autoFocus />}
        <button type="button" onClick={() => save(amount)} disabled={amount <= 0} className="mt-3 w-full rounded-2xl bg-accent py-3.5 font-bold text-on-accent active:scale-[0.98] disabled:opacity-40">
          {t('save')}
        </button>
        {current > 0 && (
          <button type="button" onClick={() => save(0)} className="mt-1 min-h-11 w-full rounded-2xl font-semibold text-expense active:bg-surface-2">
            {t('limitRemove')}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}
