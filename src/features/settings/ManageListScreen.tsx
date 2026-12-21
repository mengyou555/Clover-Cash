import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, EyeOff, GripVertical, Plus, Wallet } from 'lucide-react';
import { ItemAvatar } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { reorder } from '../../db/catalog';
import { db } from '../../db/db';
import { useAccountBalances } from '../../db/queries';
import { setAccountBalanceHidden, useSettings } from '../../db/settings';
import type { Account, Category, Transaction } from '../../db/types';
import { pushBack } from '../../lib/backStack';
import { AccountHistoryScreen } from './AccountHistoryScreen';
import { useT, type MessageKey } from '../../i18n';
import { formatBaht } from '../../lib/money';
import { CATEGORY_PALETTE, NEUTRAL } from '../../lib/palette';
import { orderCategories } from '../../lib/categories';
import { isAccountKind, ItemEditorSheet, type ManageKind } from './ItemEditorSheet';

export const MANAGE_TITLES: Record<ManageKind, MessageKey> = {
  expense: 'expenseCategories',
  income: 'incomeCategories',
  asset: 'assets',
  liability: 'liabilities',
};

type Item = Category | Account;

interface ManageListScreenProps {
  kind: ManageKind;
  onBack: () => void;
  onToast: (text: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}

export function ManageListScreen({ kind, onBack, onToast, onEditTransaction }: ManageListScreenProps) {
  const t = useT();
  const { hiddenBalanceAccountIds } = useSettings();
  const accountKind = isAccountKind(kind);
  const table = accountKind ? 'accounts' : 'categories';

  const items = useLiveQuery(
    async () => {
      const rows: Item[] = await db.table(table).where('kind').equals(kind).sortBy('order');
      const visible = rows.filter((r) => !r.archived && !('system' in r && r.system));
      if (accountKind) return visible;
      return orderCategories(visible as Category[]);
    },
    [table, kind, accountKind],
  );
  const categoryChoices = useLiveQuery(
    () => isAccountKind(kind) ? Promise.resolve([] as Category[]) : db.categories.where('kind').equals(kind).toArray(),
    [kind],
  ) ?? [];
  const accounts = useLiveQuery(() => db.accounts.orderBy('order').toArray(), []) ?? [];
  const balances = useAccountBalances();

  // Local order so a drop renders instantly instead of waiting for the write + live query.
  const [order, setOrder] = useState<Item[]>([]);
  useEffect(() => setOrder(items ?? []), [items]);

  const [editor, setEditor] = useState<{ item?: Item }>();
  /** Assets/liabilities: tapping opens that account's own history first. */
  const [historyId, setHistoryId] = useState<string>();
  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const historyAccount = historyId ? accountsById.get(historyId) : undefined;
  useEffect(() => (historyId ? pushBack(() => setHistoryId(undefined)) : undefined), [historyId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = order.findIndex((i) => i.id === active.id);
    const to = order.findIndex((i) => i.id === over.id);
    const next = arrayMove(order, from, to);
    setOrder(next);
    reorder(table, next.map((i) => i.id));
  };

  const suggestedColor = CATEGORY_PALETTE[order.length] ?? NEUTRAL;
  const editorItem = editor?.item;
  const editorSheet = (
    <ItemEditorSheet
      open={!!editor}
      kind={kind}
      item={editorItem}
      categories={categoryChoices}
      suggestedColor={suggestedColor}
      accounts={accounts}
      currentBalance={editorItem && 'openingBalance' in editorItem ? balances?.get(editorItem.id) : undefined}
      onClose={() => setEditor(undefined)}
      onDone={(msg) => {
        setEditor(undefined);
        onToast(msg);
      }}
    />
  );

  if (historyAccount) {
    return (
      <>
        <AccountHistoryScreen
          account={historyAccount}
          onBack={() => setHistoryId(undefined)}
          onEditAccount={() => setEditor({ item: historyAccount })}
          onEditTransaction={onEditTransaction}
        />
        {editorSheet}
      </>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={t(MANAGE_TITLES[kind])} onBack={onBack} />

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          <ul className="mt-4 divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {order.map((item) => (
              <SortableRow
                key={item.id}
                item={item}
                detail={
                  'openingBalance' in item
                    ? kind === 'asset' && hiddenBalanceAccountIds.includes(item.id)
                      ? t('hiddenBalance')
                      : formatBaht(balances?.get(item.id) ?? item.openingBalance)
                    : item.defaultAccountId && t.display(accountsById.get(item.defaultAccountId)?.name)
                }
                balanceHidden={'openingBalance' in item && hiddenBalanceAccountIds.includes(item.id)}
                onToggleBalance={
                  kind === 'asset' && 'openingBalance' in item
                    ? () => {
                      const hidden = hiddenBalanceAccountIds.includes(item.id);
                      setAccountBalanceHidden(item.id, !hidden).catch((error: unknown) => {
                        console.error('Failed to update account balance visibility.', error);
                        onToast(t('balanceVisibilityFailed'));
                      });
                    }
                    : undefined
                }
                parentName={
                  !('openingBalance' in item) && item.parentId
                    ? t.display(categoryChoices.find((category) => category.id === item.parentId)?.name)
                    : undefined
                }
                linked={!('openingBalance' in item) && !!item.defaultAccountId}
                onEdit={() => (accountKind ? setHistoryId(item.id) : setEditor({ item }))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      <button
        type="button"
        onClick={() => setEditor({})}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-surface-2 py-3.5 font-semibold text-accent active:bg-surface"
      >
        <Plus size={20} /> {t('add')}
      </button>

      {editorSheet}
    </div>
  );
}

interface SortableRowProps {
  item: Item;
  detail?: string | false;
  balanceHidden: boolean;
  onToggleBalance?: () => void;
  parentName?: string;
  linked: boolean;
  onEdit: () => void;
}

function SortableRow({ item, detail, balanceHidden, onToggleBalance, parentName, linked, onEdit }: SortableRowProps) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex items-center ${isDragging ? 'z-10 bg-surface-3 ring-2 ring-accent' : 'bg-surface'}`}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        aria-label={t('dragToReorder', { name: t.display(item.name) })}
        className="cursor-grab touch-none py-4 pr-1 pl-3 text-muted active:cursor-grabbing"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={20} />
      </button>
      <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 pl-2 text-left">
        <ItemAvatar icon={item.icon} color={item.color} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{t.display(item.name)}</span>
          {parentName && <span className="block truncate text-xs text-muted">{t('subcategoryOf', { name: parentName })}</span>}
        </span>
        {detail && (
          <span className="flex shrink-0 items-center gap-1 text-sm text-muted tabular-nums">
            {linked && <Wallet size={14} />}
            {detail}
          </span>
        )}
      </button>
      {onToggleBalance && (
        <button
          type="button"
          onClick={onToggleBalance}
          aria-label={t(balanceHidden ? 'showAccountBalance' : 'hideAccountBalance')}
          aria-pressed={balanceHidden}
          title={t(balanceHidden ? 'showAccountBalance' : 'hideAccountBalance')}
          className="rounded-lg p-2 text-muted active:bg-surface-2"
        >
          {balanceHidden ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      )}
    </li>
  );
}
