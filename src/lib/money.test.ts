import { describe, expect, it } from 'vitest';
import { formatBaht, groupDigits, satangToInput, toSatang } from './money';

describe('toSatang', () => {
  it('converts numpad strings exactly', () => {
    expect(toSatang('')).toBe(0);
    expect(toSatang('0.')).toBe(0);
    expect(toSatang('120')).toBe(12000);
    expect(toSatang('120.5')).toBe(12050);
    expect(toSatang('0.07')).toBe(7);
    expect(toSatang('9999999.99')).toBe(999999999);
  });

  it('avoids float drift (0.1 + 0.2)', () => {
    expect(toSatang('0.1') + toSatang('0.2')).toBe(toSatang('0.3'));
  });
});

describe('satangToInput', () => {
  it('is the inverse of toSatang', () => {
    for (const s of ['120', '120.5', '0.07', '1250.25', '9999999.99']) {
      expect(satangToInput(toSatang(s))).toBe(s);
    }
  });
});

describe('groupDigits', () => {
  it('groups while preserving typed decimals', () => {
    expect(groupDigits('')).toBe('0');
    expect(groupDigits('1250.5')).toBe('1,250.5');
    expect(groupDigits('1234567')).toBe('1,234,567');
    expect(groupDigits('3.')).toBe('3.');
    expect(groupDigits('0.05')).toBe('0.05');
  });
});

describe('formatBaht', () => {
  it('formats with Thai grouping and sign', () => {
    expect(formatBaht(125050)).toBe('฿1,250.5');
    expect(formatBaht(-6000)).toBe('−฿60');
    expect(formatBaht(8500, { signed: true })).toBe('+฿85');
  });
});
