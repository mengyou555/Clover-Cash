import { describe, expect, it } from 'vitest';
import { applyKey, keyFromKeyboard, type NumpadKey } from './amountInput';

const type = (keys: NumpadKey[], start = '') => keys.reduce(applyKey, start);

describe('applyKey', () => {
  it('builds whole numbers', () => {
    expect(type(['1', '2', '0'])).toBe('120');
  });

  it('drops leading zeros', () => {
    expect(type(['0', '0', '5'])).toBe('5');
    expect(type(['00'])).toBe('0');
  });

  it('starts a decimal with 0.', () => {
    expect(type(['.', '5'])).toBe('0.5');
  });

  it('allows only one decimal point and two decimals', () => {
    expect(type(['1', '.', '.', '2', '5', '9'])).toBe('1.25');
  });

  it('00 respects the decimal limit', () => {
    expect(type(['3', '.', '5', '00'])).toBe('3.50');
  });

  it('caps whole digits at 7', () => {
    expect(type(['9', '9', '9', '9', '9', '9', '9', '9'])).toBe('9999999');
  });

  it('backspace and clear', () => {
    expect(type(['1', '2', 'backspace'])).toBe('1');
    expect(type(['1', '2', 'clear'])).toBe('');
    expect(applyKey('', 'backspace')).toBe('');
  });
});

describe('keyFromKeyboard', () => {
  it('maps physical keys', () => {
    expect(keyFromKeyboard('7')).toBe('7');
    expect(keyFromKeyboard(',')).toBe('.');
    expect(keyFromKeyboard('Enter')).toBe('save');
    expect(keyFromKeyboard('Escape')).toBe('clear');
    expect(keyFromKeyboard('a')).toBeNull();
  });
});

describe('sanitizeAmount (phone keyboard)', () => {
  it('keeps a valid amount and drops grouping and junk', async () => {
    const { sanitizeAmount } = await import('./amountInput');
    expect(sanitizeAmount('1,250.50')).toBe('1250.50');
    expect(sanitizeAmount('1,00')).toBe('100');
    expect(sanitizeAmount('007')).toBe('7');
    expect(sanitizeAmount('.5')).toBe('0.5');
    expect(sanitizeAmount('12.345')).toBe('12.34');
    expect(sanitizeAmount('123456789')).toBe('1234567');
    expect(sanitizeAmount('๑๒๓')).toBe('123');
    expect(sanitizeAmount('abc')).toBe('');
  });
});
