import { describe, expect, it } from 'vitest';
import { addMonthsClamped, nextOccurrence, occurrences } from './recurrence';

const at = (y: number, m: number, d: number, h = 9, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const fmt = (ts: number[]) => ts.map((t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
});

describe('addMonthsClamped', () => {
  it('clamps the 31st to short months and keeps the time', () => {
    expect(fmt([addMonthsClamped(at(2026, 1, 31, 8, 30), 1)])).toEqual(['2026-2-28 8:30']);
    expect(fmt([addMonthsClamped(at(2026, 1, 31), 3)])).toEqual(['2026-4-30 9:00']);
    expect(fmt([addMonthsClamped(at(2026, 11, 15), 3)])).toEqual(['2027-2-15 9:00']);
  });
  it('maps 29 Feb to 28 Feb in non-leap years', () => {
    expect(fmt([addMonthsClamped(at(2028, 2, 29), 12)])).toEqual(['2029-2-28 9:00']);
  });
});

describe('occurrences', () => {
  it('daily: each day after the start, excluding the start itself', () => {
    const rule = { frequency: 'daily' as const, weekdays: [], startDate: at(2026, 10, 1) };
    expect(fmt(occurrences(rule, rule.startDate, at(2026, 10, 4, 12)))).toEqual([
      '2026-10-2 9:00', '2026-10-3 9:00', '2026-10-4 9:00',
    ]);
  });

  it('respects the time of day at the window edge', () => {
    const rule = { frequency: 'daily' as const, weekdays: [], startDate: at(2026, 10, 1) };
    expect(occurrences(rule, rule.startDate, at(2026, 10, 2, 8, 59))).toHaveLength(0);
  });

  it('monthly / every 2, 3, 6 months / yearly', () => {
    const start = at(2026, 1, 31);
    const until = at(2027, 2, 1);
    expect(fmt(occurrences({ frequency: 'every3months', weekdays: [], startDate: start }, start, until))).toEqual([
      '2026-4-30 9:00', '2026-7-31 9:00', '2026-10-31 9:00', '2027-1-31 9:00',
    ]);
    expect(occurrences({ frequency: 'monthly', weekdays: [], startDate: start }, start, until)).toHaveLength(12);
    expect(occurrences({ frequency: 'every2months', weekdays: [], startDate: start }, start, until)).toHaveLength(6);
    expect(occurrences({ frequency: 'every6months', weekdays: [], startDate: start }, start, until)).toHaveLength(2);
    expect(fmt(occurrences({ frequency: 'yearly', weekdays: [], startDate: start }, start, until))).toEqual(['2027-1-31 9:00']);
  });

  it('weekly: only the chosen weekdays', () => {
    // 2026-10-04 is a Sunday.
    const rule = { frequency: 'weekly' as const, weekdays: [1, 5] as (0 | 1 | 5)[], startDate: at(2026, 10, 4) };
    expect(fmt(occurrences(rule, rule.startDate, at(2026, 10, 17, 23)))).toEqual([
      '2026-10-5 9:00', '2026-10-9 9:00', '2026-10-12 9:00', '2026-10-16 9:00',
    ]);
  });

  it('catches up from lastRunDate, not from the start', () => {
    const rule = { frequency: 'daily' as const, weekdays: [], startDate: at(2026, 10, 1) };
    expect(fmt(occurrences(rule, at(2026, 10, 5, 12), at(2026, 10, 7, 12)))).toEqual(['2026-10-6 9:00', '2026-10-7 9:00']);
  });

  it('caps a huge catch-up', () => {
    const rule = { frequency: 'daily' as const, weekdays: [], startDate: at(2020, 1, 1) };
    expect(occurrences(rule, rule.startDate, at(2026, 1, 1), 1000)).toHaveLength(1000);
  });
});

describe('nextOccurrence', () => {
  it('finds the next one after now', () => {
    const rule = { frequency: 'monthly' as const, weekdays: [], startDate: at(2026, 1, 25) };
    expect(fmt([nextOccurrence(rule, at(2026, 10, 7))!])).toEqual(['2026-10-25 9:00']);
  });

  it('does not show a same-day occurrence already covered by lastRunDate', () => {
    const due = at(2026, 12, 12, 17, 48);
    const rule = {
      frequency: 'daily' as const, weekdays: [], startDate: due, lastRunDate: due,
    };
    expect(fmt([nextOccurrence(rule, at(2026, 12, 12, 17, 47))!])).toEqual(['2026-12-13 17:48']);
  });
});
