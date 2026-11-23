import { useCallback, useMemo, useState } from 'react';
import { CalendarX, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { DateTimePickerSheet } from '../../components/DateTimePickerSheet';
import { SwipeToDelete } from '../../components/SwipeToDelete';
import { TransactionRow } from '../../components/TransactionRow';
import { filterByTag, useCategoryTransactions, useDayStart, useLookups, useMonthTransactions } from '../../db/queries';
import { setTransactionTime } from '../../db/transactions';
import type { Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { monthLabel } from '../../i18n/labels';
import { formatDateTime, formatDayHeader, startOfMonth } from '../../lib/datetime';
import { groupByDay, summarize } from '../../lib/ledger';
import { FIT_SMALL, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';

/** Set when arriving from a Stats category row: one category within one period. */
export interface HistoryFilter {
  categoryId: string;
  from: number;
  to: number;
  /** e.g. "น้ำมัน · ตุลาคม" */
  label: string;
}

interface HistoryScreenProps {
  onEdit: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
  filter?: HistoryFilter;
  onClearFilter: () => void;
  onToast: (text: string) => void;
}

const netColor = (n: number) => (n < 0 ? 'text-expense' : n > 0 ? 'text-income' : 'text-muted');

export function HistoryScreen({ onEdit, onDelete, filter, onClearFilter, onToast }: HistoryScreenProps) {
  const t = useT();
  const todayStart = useDayStart();
  const thisMonth = startOfMonth(todayStart);
  const [month, setMonth] = useState(thisMonth);
  // Both queries always run (hooks can't be conditional); the unused one matches nothing.
  const monthTxs = useMonthTransactions(month);
  const filteredTxs = useCategoryTransactions(filter?.categoryId ?? '', filter?.from ?? 0, filter?.to ?? 0);
  const [tagFilter, setTagFilter] = useState<string>();
  const baseTxs = filter ? filteredTxs : monthTxs;
  const lookups = useLookups();
  const txs = useMemo(
    () => baseTxs && filterByTag(baseTxs, tagFilter),
    [baseTxs, tagFilter],
  );

  // The entry whose time is being changed from its row.
  const [timeTx, setTimeTx] = useState<Transaction>();
  const closeTime = useCallback(() => setTimeTx(undefined), []);
  const moveTo = async (ms: number) => {
    if (!timeTx || ms === timeTx.datetime) return;
    try {
      await setTransactionTime(timeTx.id, ms);
      onToast(t('timeChanged', { time: formatDateTime(ms) }));
    } catch (e) {
      onToast(String(e));
    }
  };

  const groups = useMemo(() => groupByDay(txs ?? []), [txs]);
  const total = useMemo(() => summarize(txs ?? []), [txs]);

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      {filter ? (
        // Drill-down from Stats: a removable filter chip instead of the month switcher.
        <header className="flex items-center gap-2">
          <h1 className="text-xl font-bold">{t('navHistory')}</h1>
          <span className="ml-auto flex min-w-0 items-center gap-1 rounded-full bg-accent/15 py-1 pr-1 pl-3 text-sm font-semibold text-accent">
            <span className="truncate">{filter.label}</span>
            <button type="button" onClick={onClearFilter} aria-label={t('clearFilter')} className="rounded-full p-1 active:bg-accent/20">
              <X size={16} />
            </button>
          </span>
        </header>
      ) : (
      <header className="flex items-center gap-2">
        <h1 className="flex-1 text-xl font-bold">{t('navHistory')}</h1>
        <button type="button" onClick={() => setMonth(startOfMonth(month, -1))} aria-label={t('prevMonth')} className="rounded-full p-2 text-muted active:bg-surface-2">
          <ChevronLeft size={22} />
        </button>
        <span className="min-w-28 text-center font-semibold">{monthLabel(t, month)}</span>
        <button
          type="button"
          onClick={() => setMonth(startOfMonth(month, 1))}
          disabled={month >= thisMonth}
          aria-label={t('nextMonth')}
          className="rounded-full p-2 text-muted active:bg-surface-2 disabled:opacity-25"
        >
          <ChevronRight size={22} />
        </button>
      </header>
      )}

      {lookups.tags.size > 0 && (
        <div className="mt-3">
          <div className="mb-1 px-1 text-[15px] font-semibold text-muted">{t('filterTag')}</div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              aria-pressed={!tagFilter}
              onClick={() => setTagFilter(undefined)}
              className={`min-h-11 shrink-0 rounded-full px-3 py-1.5 text-[15px] font-semibold ${!tagFilter ? 'bg-accent text-on-accent' : 'bg-surface text-muted'}`}
            >
              {t('allTags')}
            </button>
            {[...lookups.tags.values()].sort((a, b) => a.order - b.order).map((tag) => (
              <button
                key={tag.id}
                type="button"
                aria-pressed={tagFilter === tag.id}
                onClick={() => setTagFilter((current) => current === tag.id ? undefined : tag.id)}
                className={`min-h-11 shrink-0 rounded-full border px-3 py-1.5 text-[15px] font-semibold ${tagFilter === tag.id ? 'bg-surface-2' : 'bg-surface'}`}
                style={{ borderColor: tag.color }}
              >
                {tag.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Month totals */}
      <section className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-surface p-4 text-center">
        {[
          { label: t('income'), text: formatBaht(total.income), color: 'text-income' },
          { label: t('expense'), text: formatBaht(total.expense), color: 'text-expense' },
          { label: t('net'), text: formatBaht(total.net, { signed: true }), color: netColor(total.net) },
        ].map((c) => (
          <div key={c.label} className="min-w-0">
            <div className="text-xs text-muted">{c.label}</div>
            <div className={`mt-0.5 truncate font-bold tabular-nums ${c.color} ${fitText(c.text, FIT_SMALL, 'text-xs')}`}>{c.text}</div>
          </div>
        ))}
      </section>

      {txs?.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-16 text-muted">
          <CalendarX size={40} strokeWidth={1.5} />
          {t('noEntriesMonth')}
        </div>
      )}

      {/* Day groups */}
      {groups.map((g) => (
        <section key={g.dayStart} className="mt-5">
          <div className="sticky top-0 z-10 -mx-4 flex items-baseline gap-2 bg-bg/95 px-5 py-2 backdrop-blur">
            <h2 className="shrink-0 font-semibold">{formatDayHeader(g.dayStart, todayStart, t.locale, { today: t('today'), yesterday: t('yesterday') })}</h2>
            <span className="min-w-0 flex-1 truncate text-right text-xs text-muted tabular-nums">
              +{formatBaht(g.summary.income)} · −{formatBaht(g.summary.expense)}
            </span>
            <span className={`shrink-0 font-bold tabular-nums ${netColor(g.summary.net)}`}>
              {formatBaht(g.summary.net, { signed: true })}
            </span>
          </div>
          <div className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {g.items.map((tx) => (
              <SwipeToDelete key={tx.id} onTap={() => onEdit(tx)} onDelete={() => onDelete(tx)} label={t('editEntry')}>
                <div className="px-4">
                  <TransactionRow tx={tx} {...lookups} onTimeTap={() => setTimeTx(tx)} />
                </div>
              </SwipeToDelete>
            ))}
          </div>
        </section>
      ))}

      <DateTimePickerSheet open={!!timeTx} value={timeTx?.datetime ?? 0} onClose={closeTime} onPick={moveTo} />
    </div>
  );
}
