import { describe, expect, it } from 'vitest';
import { makeTranslator } from './index';
import { monthLabel, periodLabel } from './labels';

describe('labels never show a year number', () => {
  const now = new Date(2026, 9, 7).getTime();
  const th = makeTranslator('th');
  const en = makeTranslator('en');
  it('months and years are relative', () => {
    expect(monthLabel(th, new Date(2026, 9, 1).getTime(), now)).toBe('ตุลาคม');
    expect(monthLabel(en, new Date(2025, 9, 1).getTime(), now)).toBe('October · Last year');
    expect(periodLabel(th, 'year', now, now)).toBe('ปีนี้');
    expect(periodLabel(en, 'year', new Date(2023, 0, 1).getTime(), now)).toBe('3 years ago');
    expect(periodLabel(en, 'day', now, now)).toBe('Wednesday 7 Oct');
  });
});

describe('translator', () => {
  it('interpolates and switches language', () => {
    expect(makeTranslator('th')('toGoal', { amount: '฿737' })).toBe('อีก ฿737 ถึงเป้า');
    expect(makeTranslator('en')('toGoal', { amount: '฿737' })).toBe('฿737 to goal');
  });

  it('translates built-in names in English only, and keeps names riders typed', () => {
    const en = makeTranslator('en');
    expect(en.display('เงินสด')).toBe('Cash');
    expect(en.display('ร้านป้าแดง')).toBe('ร้านป้าแดง');
    expect(makeTranslator('th').display('เงินสด')).toBe('เงินสด');
  });
});
