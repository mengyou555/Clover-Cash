import { formatLongDate, formatMonth, formatShortDate, yearsAgo } from '../lib/datetime';
import { periodRange, type Period } from '../lib/stats';
import type { Translator } from './index';

/**
 * "" this year, "ปีที่แล้ว" / "Last year", "3 ปีก่อน" / "3 years ago", "ปีหน้า" / "Next year",
 * "อีก 2 ปี" / "In 2 years": a year, without a year number.
 */
export function relativeYear(t: Translator, ms: number, now = Date.now()): string {
  const n = yearsAgo(ms, now);
  if (n === 0) return '';
  if (n < 0) return n === -1 ? t('nextYear') : t('yearsAhead', { n: -n });
  return n === 1 ? t('lastYear') : t('yearsAgo', { n });
}

/** Year picker label: "ปีนี้" for this year, otherwise as relativeYear. */
export function yearLabel(t: Translator, ms: number, now = Date.now()): string {
  return relativeYear(t, ms, now) || t('thisYear');
}

const withYear = (t: Translator, label: string, ms: number, now?: number) => {
  const y = relativeYear(t, ms, now);
  return y ? `${label} · ${y}` : label;
};

/** "ตุลาคม", or "ตุลาคม · ปีที่แล้ว" for an earlier year. */
export function monthLabel(t: Translator, ms: number, now?: number): string {
  return withYear(t, formatMonth(ms, t.locale), ms, now);
}

/** Stats custom range: "1 ต.ค. – วันนี้" (with a relative year if it starts in an earlier year). */
export function customRangeLabel(t: Translator, from: number, now?: number): string {
  return t('customRange', { from: withYear(t, formatLongDate(from, t.locale), from, now) });
}

/** Stats period label: day + month / first and last day of the week / month / relative year. */
export function periodLabel(t: Translator, period: Period, anchor: number, now?: number): string {
  if (period === 'day') return withYear(t, formatLongDate(anchor, t.locale), anchor, now);
  if (period === 'week') {
    const { from, to } = periodRange('week', anchor);
    const days = `${formatShortDate(from, t.locale)} – ${formatShortDate(to - 1, t.locale)}`;
    const at = now ?? Date.now();
    return at >= from && at < to ? `${t('thisWeek')} · ${days}` : withYear(t, days, from, now);
  }
  if (period === 'month') return monthLabel(t, anchor, now);
  return relativeYear(t, anchor, now) || t('thisYear');
}
