import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarX, ChevronLeft, ChevronRight, ListFilter, Search, SearchX, X } from 'lucide-react';
import { MonthChart } from '../../components/MonthChart';
import { DateTimePickerSheet } from '../../components/DateTimePickerSheet';
import { SwipeToDelete } from '../../components/SwipeToDelete';
import { TransactionRow } from '../../components/TransactionRow';
import { useCategoryTransactions, useDayStart, useLookups, useTransactionsBetween } from '../../db/queries';
import { startOfWeek } from '../../db/timedGoals';
import { setTransactionTime } from '../../db/transactions';
import type { Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { monthLabel, yearLabel } from '../../i18n/labels';
import { categoryTrend, categoryTrendRange } from '../../lib/accountTrend';
import { pushBack } from '../../lib/backStack';
import { formatDateTime, startOfMonth, weekdayName } from '../../lib/datetime';
import { activeFilterCount, filterEntries, searchEntries, totalsBy, totalsByDay, totalsByMonth, type EntryFilter } from '../../lib/historyFilter';
import { categoryLabel } from '../../lib/categories';
import { groupByDay, summarize, type DaySummary } from '../../lib/ledger';
import { hasLimit } from '../../lib/limits';
import { FIT_SMALL, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';
import { CalendarView, calendarRange } from './CalendarView';
import { FilterSheet } from './FilterSheet';
import { MonthsView } from './MonthsView';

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

type View = 'days' | 'calendar' | 'months';
/** Search spans every date, so only the newest matches are drawn. */
const MAX_RESULTS = 200;

const netColor = (n: number) => (n < 0 ? 'text-expense' : n > 0 ? 'text-income' : 'text-muted');

export function HistoryScreen({ onEdit, onDelete, filter, onClearFilter, onToast }: HistoryScreenProps) {
  const t = useT();
  const todayStart = useDayStart();
  const thisMonth = startOfMonth(todayStart);
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState<View>('days');
  const [calendarDay, setCalendarDay] = useState<number>();
  const [entryFilter, setEntryFilter] = useState<EntryFilter>({});
  const [filterOpen, setFilterOpen] = useState(false);
  const closeFilter = useCallback(() => setFilterOpen(false), []);
  /** undefined = search closed. */
  const [query, setQuery] = useState<string>();
  const searching = !filter && query !== undefined;
  useEffect(() => (searching ? pushBack(() => setQuery(undefined)) : undefined), [searching]);

  const lookups = useLookups();
  const year = new Date(month).getFullYear();
  // What the totals cover. Undefined = every match (search and drill-down).
  const period = useMemo(() => filter || searching ? undefined
    : view === 'months' ? [new Date(year, 0, 1).getTime(), new Date(year + 1, 0, 1).getTime()]
    : [month, startOfMonth(month, 1)], [filter, searching, view, year, month]);
  // The calendar and the week totals also need the days next door that complete a week.
  const [from, to] = !period ? [0, Infinity]
    : view === 'calendar' ? calendarRange(month)
    : view === 'months' ? [new Date(year, 0, -6).getTime(), new Date(year + 1, 0, 8).getTime()]
    : period;
  // Both queries always run (hooks can't be conditional); the unused one matches nothing.
  const rangeTxs = useTransactionsBetween(from, to);
  const drillTxs = useCategoryTransactions(filter?.categoryId ?? '', filter?.from ?? 0, filter?.to ?? 0);
  // The opened category over six months, whatever period was tapped.
  const trendRange = categoryTrendRange(filter?.to ?? thisMonth, todayStart);
  const trendTxs = useCategoryTransactions(filter?.categoryId ?? '', trendRange.from, trendRange.to);
  const trend = useMemo(() => categoryTrend(trendTxs ?? [], trendRange.from, trendRange.to), [trendTxs, trendRange.from, trendRange.to]);
  const drillCategory = filter && lookups.categories.get(filter.categoryId);
  // Only today's limit is stored, so it is compared with every month shown.
  const drillLimit = drillCategory && hasLimit(drillCategory) ? drillCategory.monthlyLimit : undefined;
  const txs = useMemo(() => {
    if (filter) return drillTxs;
    const matched = rangeTxs && filterEntries(rangeTxs, entryFilter, lookups.categories);
    return matched && searching ? searchEntries(matched, query, lookups, t.display) : matched;
  }, [filter, drillTxs, rangeTxs, entryFilter, lookups, searching, query, t]);

  const goTo = (next: number) => {
    setMonth(Math.min(next, thisMonth));
    setCalendarDay(undefined);
  };
  const shift = (by: 1 | -1) => goTo(startOfMonth(month, view === 'months' ? by * 12 : by));
  const atEnd = view === 'months' ? year >= new Date(thisMonth).getFullYear() : month >= thisMonth;
  const filterCount = activeFilterCount(entryFilter);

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

  const showDays = !!filter || searching || view !== 'months';
  const dayTotals = useMemo(() => totalsByDay(view === 'calendar' ? txs ?? [] : []), [view, txs]);
  const inPeriod = useMemo(() => (period ? (txs ?? []).filter((tx) => tx.datetime >= period[0] && tx.datetime < period[1]) : txs ?? []), [txs, period]);
  const monthTotals = useMemo(() => totalsByMonth(view === 'months' ? inPeriod : []), [view, inPeriod]);
  const weekTotals = useMemo(() => totalsBy(view === 'months' ? txs ?? [] : [], startOfWeek), [view, txs]);
  const inCalendar = !filter && !searching && view === 'calendar';
  const shownDay = calendarDay ?? (month === thisMonth ? todayStart : undefined);
  const listed = useMemo(() => {
    if (!showDays) return [];
    if (searching) return (txs ?? []).slice(0, MAX_RESULTS);
    if (!inCalendar) return txs ?? [];
    return (txs ?? []).filter((tx) => new Date(tx.datetime).setHours(0, 0, 0, 0) === shownDay);
  }, [showDays, searching, inCalendar, txs, shownDay]);
  const groups = useMemo(() => groupByDay(listed), [listed]);
  const total = useMemo(() => summarize(inPeriod), [inPeriod]);

  const typeLabels = { income: 'income', expense: 'expense', transfer: 'transfer', debt_payment: 'debtPayment', asset: 'asset', liability: 'liability' } as const;
  const filterText = [
    entryFilter.types?.map((type) => t(typeLabels[type])),
    entryFilter.accountIds?.map((id) => t.display(lookups.accounts.get(id)?.name)),
    entryFilter.tagIds?.map((id) => lookups.tags.get(id)?.name),
    entryFilter.categoryIds?.map((id) => categoryLabel(lookups.categories.get(id), lookups.categories, t.display)),
  ].map((names) => names?.join(', ')).filter(Boolean).join(' · ');
  const filterButton = (
    <button
      type="button"
      onClick={() => setFilterOpen(true)}
      aria-label={filterCount ? `${t('filter')}: ${filterText}` : t('filter')}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:bg-surface-2 ${filterCount ? 'bg-accent/15 text-accent' : 'text-muted'}`}
    >
      <ListFilter size={22} />
    </button>
  );
  const blankSearch = searching && !query.trim();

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
      ) : searching ? (
        <header className="flex items-center gap-2">
          <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-surface px-4">
            <Search size={18} className="shrink-0 text-muted" />
            <input
              autoFocus
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur(); // hides the phone keyboard
                else if (e.key === 'Escape') setQuery(undefined);
              }}
              placeholder={t('searchHint')}
              aria-label={t('searchEntries')}
              className="w-full min-w-0 bg-transparent outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          {filterButton}
          <button type="button" onClick={() => setQuery(undefined)} aria-label={t('close')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-surface-2">
            <X size={22} />
          </button>
        </header>
      ) : (
        <>
          <h1 className="sr-only">{t('navHistory')}</h1>
          <header className="-ml-2 flex items-center">
            <button type="button" onClick={() => shift(-1)} aria-label={t(view === 'months' ? 'prevYear' : 'prevMonth')} className="flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-surface-2">
              <ChevronLeft size={22} />
            </button>
            <span className="min-w-24 text-center text-lg font-semibold">{view === 'months' ? yearLabel(t, month) : monthLabel(t, month)}</span>
            <button
              type="button"
              onClick={() => shift(1)}
              disabled={atEnd}
              aria-label={t(view === 'months' ? 'followingYear' : 'nextMonth')}
              className="flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-surface-2 disabled:opacity-25"
            >
              <ChevronRight size={22} />
            </button>
            <button type="button" onClick={() => setQuery('')} aria-label={t('searchEntries')} className="ml-auto flex h-11 w-11 items-center justify-center rounded-full text-muted active:bg-surface-2">
              <Search size={22} />
            </button>
            {filterButton}
          </header>
          <div role="tablist" aria-label={t('navHistory')} className="-mx-4 mt-1 flex border-b border-surface-3">
            {([['days', 'viewDays'], ['calendar', 'viewCalendar'], ['months', 'viewMonths']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={view === key}
                onClick={() => setView(key)}
                className={`-mb-px min-h-11 flex-1 border-b-2 font-semibold ${view === key ? 'border-accent text-text' : 'border-transparent text-muted'}`}
              >
                {t(label)}
              </button>
            ))}
          </div>
        </>
      )}

      {!filter && filterCount > 0 && (
        <button type="button" onClick={() => setEntryFilter({})} className="mt-3 flex min-h-11 max-w-full items-center gap-2 rounded-full bg-accent/15 pr-3 pl-4 text-sm font-semibold text-accent">
          <span className="truncate">{filterText}</span>
          <X size={16} aria-label={t('clearFilter')} className="shrink-0" />
        </button>
      )}
      {searching && <p className="mt-3 px-1 text-sm text-muted">{t('searchScope')}</p>}

      {/* Month totals */}
      {!blankSearch && <section className={`-mx-4 grid grid-cols-3 gap-2 border-b border-surface-3 bg-surface px-4 py-3 text-center ${period && !filterCount ? '' : 'mt-3 border-t'}`}>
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
      </section>}

      {filter && trend.filter((p) => p.value > 0).length > 1 && (
        <MonthChart
          title={t('categoryPerMonth')}
          points={trend}
          kind="bars"
          color={drillCategory?.kind === 'income' ? 'text-income' : 'text-expense'}
          targets={drillLimit ? trend.map(() => drillLimit) : undefined}
          targetLabel={t('trendLimit')}
        />
      )}

      {inCalendar && <CalendarView month={month} todayStart={todayStart} totals={dayTotals} selected={shownDay} onSelect={(day) => {
        goTo(startOfMonth(day));
        setCalendarDay(day);
      }} />}
      {!showDays && (
        <MonthsView
          year={month}
          todayStart={todayStart}
          totals={monthTotals}
          weekTotals={weekTotals}
          onOpen={(m) => {
            goTo(m);
            setView('days');
          }}
        />
      )}

      {txs && showDays && !blankSearch && listed.length === 0 && (!inCalendar || shownDay !== undefined) && (
        <div className={`flex flex-col items-center gap-2 text-muted ${inCalendar ? 'py-8' : 'py-16'}`}>
          {searching ? <SearchX size={40} strokeWidth={1.5} /> : <CalendarX size={40} strokeWidth={1.5} />}
          {t(searching || filterCount ? 'noResults' : inCalendar ? 'noEntriesDay' : 'noEntriesMonth')}
        </div>
      )}
      {searching && (txs?.length ?? 0) > MAX_RESULTS && (
        <p className="mt-3 px-1 text-sm text-muted">{t('resultsCapped', { n: MAX_RESULTS, total: txs!.length })}</p>
      )}

      {/* Day groups */}
      {groups.map((g) => (
        <section key={g.dayStart} className="-mx-4 mt-2.5 border-y border-surface-3 bg-surface">
          <DayHeader dayStart={g.dayStart} todayStart={todayStart} summary={g.summary} showMonth={!!filter || searching} />
          <div className="divide-y divide-surface-3 overflow-hidden">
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

      <FilterSheet open={filterOpen} filter={entryFilter} onChange={setEntryFilter} onClose={closeFilter} {...lookups} />
      <DateTimePickerSheet open={!!timeTx} value={timeTx?.datetime ?? 0} onClose={closeTime} onPick={moveTo} />
    </div>
  );
}

/** Ledger-style day heading: big date, solid weekday badge (Saturday blue, Sunday red), then money in and out. */
function DayHeader({ dayStart, todayStart, summary, showMonth }: { dayStart: number; todayStart: number; summary: DaySummary; showMonth: boolean }) {
  const t = useT();
  const day = new Date(dayStart).getDay();
  const badge = day === 0 ? 'bg-expense text-bg' : day === 6 ? 'bg-saturday text-bg' : 'bg-surface-3 text-text';
  return (
    <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-surface-3 bg-surface px-4 py-2 tabular-nums">
      <h2 className="flex shrink-0 items-center gap-2">
        <span className="text-2xl font-bold">{new Date(dayStart).getDate()}</span>
        <span>
          <span className={`inline-block rounded-md px-1.5 text-xs leading-5 font-semibold ${badge}`}>
            {dayStart === todayStart ? t('today') : weekdayName(day, t.locale, 'long').replace(/^วัน/, '')}
          </span>
          {showMonth && <span className="ml-1.5 text-xs font-semibold text-muted">{monthLabel(t, dayStart)}</span>}
          <span className="block text-xs font-normal text-muted">{t('net')} {formatBaht(summary.net, { signed: true })}</span>
        </span>
      </h2>
      <span className="ml-auto flex min-w-0 flex-wrap justify-end gap-x-4 text-sm font-semibold">
        <span className="text-income">{formatBaht(summary.income)}</span>
        <span className="text-expense">{formatBaht(summary.expense)}</span>
      </span>
    </div>
  );
}
