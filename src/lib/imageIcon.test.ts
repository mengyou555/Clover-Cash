import { describe, expect, it } from 'vitest';
import { lastEmoji } from './imageIcon';

describe('lastEmoji', () => {
  it('takes the last emoji typed, keeping multi-part ones whole', () => {
    expect(lastEmoji('🍜')).toBe('🍜');
    expect(lastEmoji('ข้าว🍜⛽')).toBe('⛽');
    expect(lastEmoji('👨‍🍳')).toBe('👨‍🍳');
    expect(lastEmoji('🇹🇭')).toBe('🇹🇭');
  });
  it('ignores plain text', () => {
    expect(lastEmoji('ข้าว')).toBeUndefined();
    expect(lastEmoji('')).toBeUndefined();
  });
});
