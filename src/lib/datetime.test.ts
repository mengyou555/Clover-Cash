import { describe, expect, it } from 'vitest';
import {
  formatDateTime, formatDayHeader, formatExportDateTime, formatLongDate, formatMonth, maskDateTime,
  parseDateTime, weekdayName, yearsAgo,
} from './datetime';

const oct7 = new Date(2026, 9, 7, 14, 35).getTime();

describe('formatDateTime', () => {
  it('shows day, month and time, never the year', () => {
    expect(formatDateTime(oct7)).toBe('07/10 14:35');
  });
});

describe('parseDateTime', () => {
  it('round-trips within the current year', () => {
    expect(parseDateTime('07/10 14:35', oct7)).toBe(oct7);
    expect(parseDateTime('01/03 08:00', oct7)).toBe(new Date(2026, 2, 1, 8).getTime());
  });

  it('takes a future-looking date as last year (31/12 typed on 2 January)', () => {
    const jan2 = new Date(2027, 0, 2, 10).getTime();
    expect(parseDateTime('31/12 22:00', jan2)).toBe(new Date(2026, 11, 31, 22).getTime());
  });

  it('allows up to a day ahead (e.g. a late-night entry for tomorrow morning)', () => {
    expect(parseDateTime('08/10 09:00', oct7)).toBe(new Date(2026, 9, 8, 9).getTime());
  });

  it('rejects impossible dates and times', () => {
    expect(parseDateTime('31/02 10:00', oct7)).toBeNull();
    expect(parseDateTime('07/10 24:00', oct7)).toBeNull();
    expect(parseDateTime('07/13 10:00', oct7)).toBeNull();
    expect(parseDateTime('07/10', oct7)).toBeNull();
  });

  it('accepts 29/02 only when the most recent such date exists', () => {
    // On 7 Oct 2028 (a leap year), 29/02 is this year's.
    expect(parseDateTime('29/02 09:00', new Date(2028, 9, 7).getTime())).toBe(new Date(2028, 1, 29, 9).getTime());
    // In 2026 neither 2026 nor 2025 had a 29 Feb.
    expect(parseDateTime('29/02 09:00', oct7)).toBeNull();
  });
});

describe('maskDateTime', () => {
  it('inserts separators progressively', () => {
    expect(maskDateTime('07')).toBe('07');
    expect(maskDateTime('0710')).toBe('07/10');
    expect(maskDateTime('071014')).toBe('07/10 14');
    expect(maskDateTime('071014359')).toBe('07/10 14:35');
    expect(maskDateTime('07/10 14:35')).toBe('07/10 14:35');
  });
});

describe('labels without a year', () => {
  it('long date, month and weekday names in both languages', () => {
    expect(formatLongDate(oct7, 'en-GB')).toBe('Wednesday 7 Oct');
    expect(formatLongDate(oct7, 'th-TH')).not.toMatch(/25\d\d|20\d\d/);
    expect(formatMonth(oct7, 'en-GB')).toBe('October');
    expect(formatMonth(oct7, 'th-TH')).toBe('ตุลาคม');
    expect(weekdayName(0, 'en-GB')).toBe('Sun');
    expect(weekdayName(1, 'en-GB', 'long')).toBe('Monday');
  });

  it('day headers', () => {
    const today = new Date(2026, 9, 7).getTime();
    const labels = { today: 'Today', yesterday: 'Yesterday' };
    expect(formatDayHeader(today, today, 'en-GB', labels)).toBe('Today');
    expect(formatDayHeader(new Date(2026, 9, 6).getTime(), today, 'en-GB', labels)).toBe('Yesterday');
    expect(formatDayHeader(new Date(2026, 9, 5).getTime(), today, 'en-GB', labels)).toBe('Mon 5 Oct');
  });

  it('yearsAgo', () => {
    expect(yearsAgo(new Date(2025, 5, 1).getTime(), oct7)).toBe(1);
    expect(yearsAgo(oct7, oct7)).toBe(0);
  });
});

describe('export format keeps the full date', () => {
  it('formats', () => {
    expect(formatExportDateTime(oct7)).toBe('07/10/2026 14:35');
  });
});
