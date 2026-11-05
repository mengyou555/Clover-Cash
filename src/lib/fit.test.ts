import { describe, expect, it } from 'vitest';
import { FIT_HERO, fitText } from './fit';
import { formatBaht } from './money';

describe('fitText', () => {
  it('steps the hero font down for the largest possible amounts', () => {
    expect(fitText(formatBaht(125000, { signed: true }), FIT_HERO, 'text-2xl')).toBe('text-5xl'); // +฿1,250
    expect(fitText(formatBaht(1234567, { signed: true }), FIT_HERO, 'text-2xl')).toBe('text-4xl'); // +฿12,345.67
    expect(fitText(formatBaht(12345678, { signed: true }), FIT_HERO, 'text-2xl')).toBe('text-3xl'); // +฿123,456.78
    expect(fitText(formatBaht(-999999999, { signed: true }), FIT_HERO, 'text-2xl')).toBe('text-2xl'); // −฿9,999,999.99
  });
});
