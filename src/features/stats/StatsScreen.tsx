import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChartPie, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { DateTimePickerSheet } from '../../components/DateTimePickerSheet';
import { PieChart, type PieDatum } from '../../components/PieChart';
import { ItemAvatar } from '../../components/Icon';
import { Segmented } from '../../components/Segmented';
import { useDayStart, useLookups, useRangeTransactions, useTransactionsBetween } from '../../db/queries';
import type { HistoryFilter } from '../history/HistoryScreen';
import { useT } from '../../i18n';
import { customRangeLabel, periodLabel } from '../../i18n/labels';
import { startOfMonth } from '../../lib/datetime';
import { summarize } from '../../lib/ledger';
import { formatBaht } from '../../lib/money';
import { STATS_CHART_PALETTE, STATS_OTHER } from '../../lib/palette';
import { categoryLabel } from '../../lib/categories';
import { AdviceCard } from './AdviceCard';
import { CompareView } from './CompareView';
import { SummaryCards } from './SummaryCards';
import { TrendView } from './TrendView';
import { breakdown, chartSlots, donutSegments, FOLDED_ID, formatPct, periodRange, shiftAnchor, type Period } from '../../lib/stats';

type Kind = 'income' | 'expense' | 'trend' | 'compare';
/** The comparison a category was opened from, so Back from History shows it again. */
let comparedMonth: number | undefined;
/** The calendar periods, or a custom "from a chosen day until today". */
type ViewPeriod = Period | 'custom';

interface StatsScreenProps {
  /** Tapping a category row opens History filtered to that category and period. */
  onDrill: (filter: HistoryFilter) => void;
}

function badgeTextColor(color: string) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  if (!match) return 'var(--text)';
  const channels = [1, 3, 5].map((index) => Number.parseInt(match[1].slice(index, index + 2), 16) / 255);
  const luminance = channels
    .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
    .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
  return luminance > 0.179 ? '#11151a' : '#ffffff';
}

export function StatsScreen({ onDrill }: StatsScreenProps) {
  const t = useT();
  const KIND_OPTIONS = [
    { value: 'income' as const, label: t('income'), activeClass: 'text-income' },
    { value: 'expense' as const, label: t('expense'), activeClass: 'text-expense' },
    { value: 'trend' as const, label: t('trend') },
    { value: 'compare' as const, label: t('compare') },
  ];
  const PERIOD_OPTIONS: { value: ViewPeriod; label: string }[] = [
    { value: 'day', label: t('periodDay') },
    { value: 'week', label: t('periodWeek') },
    { value: 'month', label: t('periodMonth') },
    { value: 'year', label: t('periodYear') },
    { value: 'custom', label: t('periodCustom') },
  ];
  const today = useDayStart();
  const [kind, setKind] = useState<Kind>(comparedMonth === undefined ? 'expense' : 'compare');
  const [compareMonth, setCompareMonth] = useState(comparedMonth ?? today);
  useEffect(() => {
    comparedMonth = undefined;
  }, []);
  const [period, setPeriod] = useState<ViewPeriod>('month');
  const [anchor, setAnchor] = useState(today);
  /** Custom range: from this day up to and including today. */
  const [customFrom, setCustomFrom] = useState(() => startOfMonth(today));
  const [menuOpen, setMenuOpen] = useState(false);
  const [fromPickerOpen, setFromPickerOpen] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [hovered, setHovered] = useState<string>();

  const custom = period === 'custom';
  const { from, to } = custom ? { from: customFrom, to: shiftAnchor('day', today, 1) } : periodRange(period, anchor);
  const atLatest = custom || from >= periodRange(period, today).from;
  const rangeLabel = custom ? customRangeLabel(t, customFrom) : periodLabel(t, period, anchor);
  const txs = useRangeTransactions(kind === 'income' ? 'income' : 'expense', from, to);
  const { categories } = useLookups();
  const periodTxs = useTransactionsBetween(from, to);
  const summary = useMemo(() => summarize(periodTxs ?? []), [periodTxs]);

  const tipCategoryId = kind === 'income'
    ? [...categories.values()].find((c) => c.name === 'ทิป')?.id
    : undefined;
  const { rows } = useMemo(() => breakdown(txs ?? [], tipCategoryId), [txs, tipCategoryId]);
  const segments = useMemo(
    () => donutSegments(rows, (id) => categories.get(id)?.order ?? Number.MAX_SAFE_INTEGER),
    [rows, categories],
  );
  const foldedIds = useMemo(() => {
    const shown = new Set(segments.map((s) => s.id));
    return new Set(rows.filter((r) => !shown.has(r.categoryId)).map((r) => r.categoryId));
  }, [rows, segments]);

  const segmentName = (id: string) =>
    id === FOLDED_ID
      ? t('otherN', { n: foldedIds.size })
      : categoryLabel(categories.get(id), categories, t.display);
  const slots = useMemo(
    () => chartSlots(segments.flatMap((s) => categories.get(s.id) ?? []), STATS_CHART_PALETTE.length),
    [segments, categories],
  );
  const chartColor = (id: string) => {
    if (id === FOLDED_ID) return STATS_OTHER;
    const slot = slots.get(id);
    return slot === undefined ? STATS_OTHER : STATS_CHART_PALETTE[slot];
  };
  const pieData: PieDatum[] = segments.map((s) => {
    const name = segmentName(s.id);
    const percentage = formatPct(s.pct);
    return {
      id: s.id,
      value: s.amount,
      color: chartColor(s.id),
      name,
      percentage,
      label: `${name} ${percentage}`,
    };
  });

  // A list row inside the folded group highlights the folded segment.
  const segmentFor = (id: string) => (foldedIds.has(id) ? FOLDED_ID : id);
  const activeSegment = hovered ?? (selected && segmentFor(selected));

  const reset = () => {
    setSelected(undefined);
    setHovered(undefined);
  };
  const toggle = (id: string) => setSelected((cur) => (cur === id ? undefined : id));

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      {/* Title + period menu (top right) */}
      <div className="relative flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('navStats')}</h1>
        {(kind === 'income' || kind === 'expense') && <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={t('period')}
          className="flex items-center gap-1.5 rounded-full bg-surface py-2 pr-3 pl-3.5 text-sm font-semibold active:bg-surface-2"
        >
          <CalendarDays size={16} className="text-muted" />
          {PERIOD_OPTIONS.find((o) => o.value === period)?.label}
          <ChevronDown size={16} className={`text-muted transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
        </button>}
        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} aria-hidden />
            <ul role="menu" aria-label={t('period')} className="absolute top-full right-0 z-20 mt-2 w-44 overflow-hidden rounded-2xl bg-surface-2 py-1 shadow-lg" style={{ animation: 'fade-in 120ms ease-out' }}>
              {PERIOD_OPTIONS.map((o) => (
                <li key={o.value} role="none">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={o.value === period}
                    onClick={() => {
                      setMenuOpen(false);
                      if (o.value === 'custom') setFromPickerOpen(true);
                      else {
                        setPeriod(o.value);
                        reset();
                      }
                    }}
                    className="flex w-full items-center justify-between px-4 py-3 text-left font-semibold active:bg-surface-3"
                  >
                    {o.label}
                    {o.value === period && <Check size={18} className="text-accent" />}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="mt-4">
        <Segmented label={t('type')} size="lg" options={KIND_OPTIONS} value={kind} onChange={(k) => { setKind(k); reset(); }} />
      </div>

      {kind === 'trend' ? <TrendView today={today} /> : kind === 'compare' ? (
        <CompareView
          today={today}
          month={compareMonth}
          onMonth={setCompareMonth}
          onDrill={(filter) => {
            comparedMonth = compareMonth;
            onDrill(filter);
          }}
        />
      ) : (<>

      {/* Period navigator; a custom range shows its start date instead (tap to change) */}
      {custom ? (
        <button
          type="button"
          onClick={() => setFromPickerOpen(true)}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-full py-2 font-semibold active:bg-surface-2"
        >
          <CalendarDays size={18} className="text-muted" />
          {rangeLabel}
          <ChevronDown size={18} className="text-muted" />
        </button>
      ) : (
        <div className="mt-3 flex items-center">
          <button type="button" onClick={() => { setAnchor(shiftAnchor(period, anchor, -1)); reset(); }} aria-label={t('previous')} className="rounded-full p-2 text-muted active:bg-surface-2">
            <ChevronLeft size={22} />
          </button>
          <span className="flex-1 text-center font-semibold">{rangeLabel}</span>
          <button
            type="button"
            onClick={() => { setAnchor(shiftAnchor(period, anchor, 1)); reset(); }}
            disabled={atLatest}
            aria-label={t('next')}
            className="rounded-full p-2 text-muted active:bg-surface-2 disabled:opacity-25"
          >
            <ChevronRight size={22} />
          </button>
        </div>
      )}

      <DateTimePickerSheet
        open={fromPickerOpen}
        value={customFrom}
        dateOnly
        max={today}
        title={t('customFromTitle')}
        onClose={() => setFromPickerOpen(false)}
        onPick={(ms) => {
          setCustomFrom(ms);
          setPeriod('custom');
          reset();
        }}
      />

      <SummaryCards summary={summary} />
      {kind === 'expense' && period === 'month' && atLatest && (
        <AdviceCard
          dayStart={today}
          onOpenCategory={(id) => onDrill({ categoryId: id, from, to, label: `${categoryLabel(categories.get(id), categories, t.display)} · ${rangeLabel}` })}
        />
      )}

      {/* Pie chart */}
      <section className="mt-2 flex flex-col items-center rounded-2xl bg-surface px-4 py-5">
        <PieChart
          data={pieData}
          activeId={activeSegment}
          onHover={setHovered}
          onSelect={toggle}
        />
        {rows.length === 0 && txs && (
          <p className="mt-4 flex items-center gap-2 text-muted">
            <ChartPie size={18} /> {kind === 'income' ? t('noIncome') : t('noExpense')}
          </p>
        )}
      </section>

      {/* Category list with color-coded percentages and amounts */}
      {rows.length > 0 && (
        <section className="mt-4 overflow-hidden rounded-2xl bg-surface">
          <ul className="divide-y divide-surface-2">
            {rows.map((r) => {
              const cat = categories.get(r.categoryId);
              const color = foldedIds.has(r.categoryId) ? STATS_OTHER : chartColor(r.categoryId);
              const on = activeSegment !== undefined && segmentFor(r.categoryId) === activeSegment;
              return (
                <li key={r.categoryId}>
                  <button
                    type="button"
                    onClick={() => onDrill({ categoryId: r.categoryId, from, to, label: `${categoryLabel(cat, categories, t.display)} · ${rangeLabel}` })}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(segmentFor(r.categoryId))}
                    onPointerLeave={(e) => e.pointerType === 'mouse' && setHovered(undefined)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${on ? 'bg-surface-2' : ''}`}
                  >
                    <span
                      className="w-11 shrink-0 rounded-lg px-1 py-1.5 text-center text-xs font-bold tabular-nums"
                      style={{ backgroundColor: color, color: badgeTextColor(color) }}
                    >
                      {Math.round(r.pct)}%
                    </span>
                    <ItemAvatar icon={cat?.icon ?? 'receipt'} color={color} />
                    <span className="min-w-0 flex-1 truncate font-semibold">{categoryLabel(cat, categories, t.display)}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatBaht(r.amount)}</span>
                    <ChevronRight size={18} className="shrink-0 text-muted" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      </>)}
    </div>
  );
}
