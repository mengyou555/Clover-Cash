import { useMemo, useState } from 'react';
import { CalendarDays, ChartPie, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { DateTimePickerSheet } from '../../components/DateTimePickerSheet';
import { DonutChart, type DonutDatum } from '../../components/DonutChart';
import { ItemAvatar } from '../../components/Icon';
import { Segmented } from '../../components/Segmented';
import { useDayStart, useLookups, useRangeTransactions } from '../../db/queries';
import type { HistoryFilter } from '../history/HistoryScreen';
import { useT } from '../../i18n';
import { customRangeLabel, periodLabel } from '../../i18n/labels';
import { startOfMonth } from '../../lib/datetime';
import { FIT_CENTER, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';
import { FOLDED } from '../../lib/palette';
import { TrendView } from './TrendView';
import { breakdown, donutSegments, FOLDED_ID, formatPct, periodRange, shiftAnchor, type Period } from '../../lib/stats';

type Kind = 'income' | 'expense' | 'trend';
/** The three calendar periods, or a custom "from a chosen day until today". */
type ViewPeriod = Period | 'custom';

interface StatsScreenProps {
  /** Tapping a category row opens History filtered to that category and period. */
  onDrill: (filter: HistoryFilter) => void;
}

export function StatsScreen({ onDrill }: StatsScreenProps) {
  const t = useT();
  const KIND_OPTIONS = [
    { value: 'income' as const, label: t('income'), activeClass: 'text-income' },
    { value: 'expense' as const, label: t('expense'), activeClass: 'text-expense' },
    { value: 'trend' as const, label: t('trend') },
  ];
  const PERIOD_OPTIONS: { value: ViewPeriod; label: string }[] = [
    { value: 'day', label: t('periodDay') },
    { value: 'month', label: t('periodMonth') },
    { value: 'year', label: t('periodYear') },
    { value: 'custom', label: t('periodCustom') },
  ];
  const today = useDayStart();
  const [kind, setKind] = useState<Kind>('expense');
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
  const txs = useRangeTransactions(kind === 'trend' ? 'expense' : kind, from, to);
  const { categories } = useLookups();

  const tipCategoryId = kind === 'income'
    ? [...categories.values()].find((c) => c.name === 'ทิป')?.id
    : undefined;
  const { total, rows } = useMemo(() => breakdown(txs ?? [], tipCategoryId), [txs, tipCategoryId]);
  const segments = useMemo(
    () => donutSegments(rows, (id) => categories.get(id)?.order ?? Number.MAX_SAFE_INTEGER),
    [rows, categories],
  );
  const foldedIds = useMemo(() => {
    const shown = new Set(segments.map((s) => s.id));
    return new Set(rows.filter((r) => !shown.has(r.categoryId)).map((r) => r.categoryId));
  }, [rows, segments]);

  const segmentName = (id: string) =>
    id === FOLDED_ID ? t('otherN', { n: foldedIds.size }) : t.display(categories.get(id)?.name);
  const donutData: DonutDatum[] = segments.map((s) => ({
    id: s.id,
    value: s.amount,
    color: s.id === FOLDED_ID ? FOLDED : (categories.get(s.id)?.color ?? FOLDED),
    label: `${segmentName(s.id)} ${formatPct(s.pct)}`,
  }));

  // A list row inside the folded group highlights the folded segment.
  const segmentFor = (id: string) => (foldedIds.has(id) ? FOLDED_ID : id);
  const activeSegment = hovered ?? (selected && segmentFor(selected));
  const active = segments.find((s) => s.id === activeSegment);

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
        {kind !== 'trend' && <button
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

      {kind === 'trend' ? <TrendView today={today} /> : (<>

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

      {/* Donut */}
      <section className="mt-2 flex flex-col items-center rounded-2xl bg-surface py-6">
        <DonutChart
          data={donutData}
          activeId={activeSegment}
          onHover={setHovered}
          onSelect={toggle}
          center={
            active ? (
              <>
                <span className="line-clamp-1 text-sm text-muted">{segmentName(active.id)}</span>
                <span className="text-3xl font-bold">{formatPct(active.pct)}</span>
                <span className="text-sm tabular-nums">{formatBaht(active.amount)}</span>
              </>
            ) : (
              <>
                <span className="text-sm text-muted">{kind === 'income' ? t('totalIncome') : t('totalExpense')}</span>
                <span className={`font-bold whitespace-nowrap ${fitText(formatBaht(total), FIT_CENTER, 'text-xl')} ${kind === 'income' ? 'text-income' : 'text-expense'}`}>
                  {formatBaht(total)}
                </span>
              </>
            )
          }
        />
        {rows.length === 0 && txs && (
          <p className="mt-4 flex items-center gap-2 text-muted">
            <ChartPie size={18} /> {kind === 'income' ? t('noIncome') : t('noExpense')}
          </p>
        )}
      </section>

      {/* Category list with explicit percentages (also the chart's table view) */}
      {rows.length > 0 && (
        <section className="mt-4 overflow-hidden rounded-2xl bg-surface">
          <ul className="divide-y divide-surface-2">
            {rows.map((r) => {
              const cat = categories.get(r.categoryId);
              const color = cat?.color ?? FOLDED;
              const on = activeSegment !== undefined && segmentFor(r.categoryId) === activeSegment;
              return (
                <li key={r.categoryId}>
                  <button
                    type="button"
                    onClick={() => onDrill({ categoryId: r.categoryId, from, to, label: `${t.display(cat?.name)} · ${rangeLabel}` })}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(segmentFor(r.categoryId))}
                    onPointerLeave={(e) => e.pointerType === 'mouse' && setHovered(undefined)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${on ? 'bg-surface-2' : ''}`}
                  >
                    <ItemAvatar icon={cat?.icon ?? 'receipt'} color={color} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate font-semibold">{t.display(cat?.name)}</span>
                        <span className="shrink-0 font-bold">{formatPct(r.pct)}</span>
                        <span className="ml-auto shrink-0 font-semibold tabular-nums">{formatBaht(r.amount)}</span>
                      </span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                        <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${r.pct}%`, backgroundColor: color }} />
                      </span>
                    </span>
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
