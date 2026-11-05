/*
 * Dates in the app never show a year: entries are "DD/MM HH:mm", headers are day + month.
 * (Exports keep full dates, because a spreadsheet without years can't be sorted or filtered.)
 */

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = 86_400_000;

/** Epoch ms → "DD/MM HH:mm" in local time. */
export function formatDateTime(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * "DD/MM HH:mm" → epoch ms, or null if it isn't a real date/time. With no year typed, the date is
 * taken as the most recent one: anything more than a day in the future means last year
 * (typing 31/12 on 2 January is last New Year's Eve, not next).
 */
export function parseDateTime(text: string, now = Date.now()): number | null {
  const m = /^(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [day, month, hour, minute] = m.slice(1).map(Number);
  if (hour > 23 || minute > 59 || month < 1 || month > 12) return null;
  const build = (year: number) => {
    const d = new Date(year, month - 1, day, hour, minute);
    // Reject roll-overs like 31/02 → 03/03 (29/02 is only valid in a leap year).
    return d.getDate() === day && d.getMonth() === month - 1 ? d.getTime() : null;
  };
  const year = new Date(now).getFullYear();
  const thisYear = build(year);
  if (thisYear !== null && thisYear <= now + DAY) return thisYear;
  return build(year - 1);
}

/** Formats typed digits as the user goes: "07101435" → "07/10 14:35". */
export function maskDateTime(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8);
  const date = [d.slice(0, 2), d.slice(2, 4)].filter(Boolean).join('/');
  const time = [d.slice(4, 6), d.slice(6, 8)].filter(Boolean).join(':');
  return time ? `${date} ${time}` : date;
}

/** Local midnight of the day containing `ms`. */
export function startOfDay(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

/** First moment of the month containing `ms`, shifted by `offset` months. */
export function startOfMonth(ms: number, offset = 0): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime();
}

/** "วันพุธที่ 7 ต.ค." / "Wednesday 7 Oct" */
export function formatLongDate(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'short' }).format(ms);
}

/** "7 ต.ค." / "7 Oct" */
export function formatShortDate(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(ms);
}

/** "ตุลาคม" / "October" */
export function formatMonth(ms: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long' }).format(ms);
}

/** "จ." / "Mon" for weekday 0 = Sunday … 6 = Saturday. */
export function weekdayName(day: number, locale: string, width: 'short' | 'long' = 'short'): string {
  // 2026-10-04 is a Sunday.
  return new Intl.DateTimeFormat(locale, { weekday: width }).format(new Date(2026, 9, 4 + day));
}

/** Whole calendar years between `ms` and `now` (0 = this year), for "last year" style labels. */
export function yearsAgo(ms: number, now = Date.now()): number {
  return new Date(now).getFullYear() - new Date(ms).getFullYear();
}

/** History day header: today / yesterday labels, else "จ. 5 ต.ค.". */
export function formatDayHeader(
  dayStart: number, todayStart: number, locale: string, labels: { today: string; yesterday: string },
): string {
  if (dayStart === todayStart) return labels.today;
  if (dayStart === startOfDay(todayStart - 1)) return labels.yesterday;
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(dayStart);
}

/** "14:35" */
export function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Full Gregorian "DD/MM/YYYY HH:mm", for exports only. */
export function formatExportDateTime(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
