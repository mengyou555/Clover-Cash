import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useT } from '../i18n';
import { monthLabel, relativeYear, yearLabel } from '../i18n/labels';
import { formatLongDate, formatMonth, formatTime, startOfDay, startOfMonth, weekdayName } from '../lib/datetime';
import { BottomSheet } from './BottomSheet';

interface DateTimePickerSheetProps {
  open: boolean;
  value: number;
  onClose: () => void;
  onPick: (ms: number) => void;
  /** Pick a day only (no time wheels); the result is that day's start. */
  dateOnly?: boolean;
  /** Latest pickable moment (e.g. today for a stats range). Default: no limit. */
  max?: number;
  title?: string;
}

const ROW = 40;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * In-app date + time picker: a month calendar (any day, month or year, past or future) and
 * hour/minute wheels. Tapping the month name switches to a month grid with a year switcher. Built
 * in-app rather than the native datetime-local picker, which shows a year number (rule: years are
 * relative labels only) and doesn't open reliably from a hidden input in the Android WebView.
 */
export function DateTimePickerSheet({ open, value, onClose, onPick, dateOnly, max, title }: DateTimePickerSheetProps) {
  const t = useT();
  const [draft, setDraft] = useState(value);
  const [view, setView] = useState(() => startOfMonth(value));
  /** Month grid + year switcher instead of the day calendar. */
  const [monthGrid, setMonthGrid] = useState(false);
  // Reset to the current value each time the sheet opens (state adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(value);
      setView(startOfMonth(value));
      setMonthGrid(false);
    }
  }

  const now = Date.now();
  const today = startOfDay(now);
  const maxDay = max === undefined ? undefined : startOfDay(max);
  const d = new Date(draft);
  const set = (patch: { y?: number; m?: number; day?: number; h?: number; min?: number }) =>
    setDraft(new Date(patch.y ?? d.getFullYear(), patch.m ?? d.getMonth(), patch.day ?? d.getDate(), patch.h ?? d.getHours(), patch.min ?? d.getMinutes()).getTime());

  const v = new Date(view);
  const lead = v.getDay();
  const days = new Date(v.getFullYear(), v.getMonth() + 1, 0).getDate();
  const selectedDay = startOfDay(draft);
  const year = relativeYear(t, draft, now);

  const confirm = () => {
    onPick(dateOnly ? startOfDay(draft) : draft);
    onClose();
  };
  const toNow = () => {
    setDraft(now);
    setView(startOfMonth(now));
    setMonthGrid(false);
  };
  const viewYear = v.getFullYear();
  /** Moves the calendar by whole years, keeping the month. */
  const shiftYear = (by: number) => setView(new Date(viewYear + by, v.getMonth(), 1).getTime());

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title ?? (dateOnly ? t('pickDate') : t('pickDateTime'))}
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={toNow} className="flex-1 rounded-2xl bg-surface-2 py-3.5 font-semibold active:bg-surface-3">
            {dateOnly ? t('today') : t('now')}
          </button>
          <button type="button" onClick={confirm} className="flex-[2] rounded-2xl bg-accent py-3.5 font-bold text-on-accent active:opacity-80">
            {t('done')}
          </button>
        </div>
      }
    >
      <div className="px-2">
        <p className="text-center text-lg font-bold tabular-nums" aria-live="polite">
          {formatLongDate(draft, t.locale)}{year && ` · ${year}`}{!dateOnly && ` · ${formatTime(draft)}`}
        </p>

        {/* Month switcher (or year switcher in the month grid). The label toggles the grid. */}
        <div className="mt-3 flex items-center">
          <button
            type="button"
            onClick={() => (monthGrid ? shiftYear(-1) : setView(startOfMonth(view, -1)))}
            aria-label={monthGrid ? t('prevYear') : t('prevMonth')}
            className="rounded-full p-2 text-muted active:bg-surface-2"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            type="button"
            onClick={() => setMonthGrid((g) => !g)}
            aria-expanded={monthGrid}
            aria-label={t('pickMonthYear')}
            className="flex flex-1 items-center justify-center gap-1 rounded-full py-1.5 font-semibold active:bg-surface-2"
          >
            {monthGrid ? yearLabel(t, view, now) : monthLabel(t, view, now)}
            <ChevronDown size={18} className={`text-muted transition-transform ${monthGrid ? 'rotate-180' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => (monthGrid ? shiftYear(1) : setView(startOfMonth(view, 1)))}
            disabled={maxDay !== undefined && (monthGrid ? viewYear >= new Date(maxDay).getFullYear() : view >= startOfMonth(maxDay))}
            aria-label={monthGrid ? t('followingYear') : t('nextMonth')}
            className="rounded-full p-2 text-muted active:bg-surface-2 disabled:opacity-25"
          >
            <ChevronRight size={22} />
          </button>
        </div>

        {monthGrid ? (
          <div className="mt-2 grid grid-cols-3 gap-2">
            {Array.from({ length: 12 }, (_, m) => {
              const first = new Date(viewYear, m, 1).getTime();
              const current = viewYear === d.getFullYear() && m === d.getMonth();
              return (
                <button
                  key={m}
                  type="button"
                  disabled={maxDay !== undefined && first > maxDay}
                  onClick={() => {
                    setView(first);
                    setMonthGrid(false);
                  }}
                  aria-pressed={current}
                  className={`rounded-xl py-3 font-semibold transition-colors disabled:opacity-25 ${current ? 'bg-accent text-on-accent' : 'bg-surface-2 active:bg-surface-3'}`}
                >
                  {formatMonth(first, t.locale)}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            {/* Calendar */}
            <div className="mt-1 grid grid-cols-7 text-center text-xs text-muted">
              {Array.from({ length: 7 }, (_, i) => <span key={i} className="py-1">{weekdayName(i, t.locale)}</span>)}
            </div>
            <div className="grid grid-cols-7 gap-y-1">
              {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
              {Array.from({ length: days }, (_, i) => {
                const day = i + 1;
                const start = new Date(viewYear, v.getMonth(), day).getTime();
                const selected = start === selectedDay;
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={maxDay !== undefined && start > maxDay}
                    onClick={() => set({ y: viewYear, m: v.getMonth(), day })}
                    aria-pressed={selected}
                    aria-label={formatLongDate(start, t.locale)}
                    className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full tabular-nums transition-colors disabled:opacity-25 ${
                      selected ? 'bg-accent font-bold text-on-accent' : start === today ? 'font-bold text-accent ring-1 ring-accent' : 'active:bg-surface-2'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Time */}
        {!dateOnly && (
          <div className="mt-4 flex items-center justify-center gap-2">
            <Wheel count={24} value={d.getHours()} onChange={(h) => set({ h })} label={t('hour')} />
            <span className="text-2xl font-bold">:</span>
            <Wheel count={60} value={d.getMinutes()} onChange={(min) => set({ min })} label={t('minute')} />
          </div>
        )}

      </div>
    </BottomSheet>
  );
}

interface WheelProps {
  count: number;
  value: number;
  onChange: (n: number) => void;
  label: string;
}

/** Scroll-snap number wheel, three rows tall with the middle row selected. */
export function Wheel({ count, value, onChange, label }: WheelProps) {
  const ref = useRef<HTMLDivElement>(null);

  // Follow outside changes (open, "Now"). While the finger is scrolling the index already matches, so
  // this never fights the user.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && Math.round(el.scrollTop / ROW) !== value) el.scrollTop = value * ROW;
  }, [value]);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const i = Math.min(count - 1, Math.max(0, Math.round(el.scrollTop / ROW)));
    if (i !== value) onChange(i);
  };

  const step = (by: number) => onChange((value + by + count) % count);

  return (
    <div className="relative w-20">
      <div className="pointer-events-none absolute inset-x-0 rounded-xl bg-surface-2" style={{ top: ROW, height: ROW }} />
      <div
        ref={ref}
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={count - 1}
        aria-valuetext={pad(value)}
        onScroll={onScroll}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') step(-1);
          else if (e.key === 'ArrowDown') step(1);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
        className="relative snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{ height: ROW * 3, paddingBlock: ROW }}
      >
        {Array.from({ length: count }, (_, i) => (
          <div
            key={i}
            onClick={() => ref.current?.scrollTo({ top: i * ROW, behavior: 'smooth' })}
            className={`flex snap-center items-center justify-center text-xl tabular-nums transition-colors ${i === value ? 'font-bold' : 'text-muted'}`}
            style={{ height: ROW }}
          >
            {pad(i)}
          </div>
        ))}
      </div>
    </div>
  );
}
