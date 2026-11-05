import { describe, expect, it } from 'vitest';
import { recentNotes } from './queries';

describe('recentNotes', () => {
  it('lists distinct notes, most recently used first, skipping blanks', () => {
    const txs = [
      { note: 'ข้าวมันไก่', datetime: 1 },
      { note: '', datetime: 5 },
      { note: 'เติมน้ำมัน', datetime: 3 },
      { note: 'ข้าวมันไก่ ', datetime: 4 },
      { note: 'กาแฟ', datetime: 2 },
    ];
    expect(recentNotes(txs)).toEqual(['ข้าวมันไก่', 'เติมน้ำมัน', 'กาแฟ']);
  });

  it('stops at the limit', () => {
    const txs = Array.from({ length: 10 }, (_, i) => ({ note: `n${i}`, datetime: i }));
    expect(recentNotes(txs, 3)).toEqual(['n9', 'n8', 'n7']);
  });
});
