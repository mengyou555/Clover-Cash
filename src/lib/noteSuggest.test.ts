import { describe, expect, it } from 'vitest';
import { splitGhost } from '../features/entry/NoteInput';
import { buildVocabulary, completion, filterHistory } from './noteSuggest';

describe('splitGhost', () => {
  it('keeps a Thai vowel mark with its letter', () => {
    expect(splitGhost('ข้าวม', 'ันไก่')).toEqual(['ข้าว', 'มันไก่']);
  });
  it('splits right after the typed text otherwise', () => {
    expect(splitGhost('gr', 'ab food')).toEqual(['gr', 'ab food']);
    expect(splitGhost('ข้าว', 'มันไก่')).toEqual(['ข้าว', 'มันไก่']);
  });
});

const HISTORY = ['ข้าวมันไก่', 'กาแฟเย็น', 'ข้าวผัดกุ้ง', 'เติมน้ำมัน เต็มถัง', 'Grab food'];

describe('filterHistory', () => {
  it('shows the whole history (newest first) when nothing is typed', () => {
    expect(filterHistory(HISTORY, '')).toEqual(HISTORY);
    expect(filterHistory(HISTORY, '  ', 2)).toEqual(HISTORY.slice(0, 2));
  });

  it('puts notes starting with the text before ones merely containing it', () => {
    expect(filterHistory(['ไก่ทอด', 'ข้าวมันไก่', 'ไก่ย่าง'], 'ไก่')).toEqual(['ไก่ทอด', 'ไก่ย่าง', 'ข้าวมันไก่']);
  });

  it('is case-insensitive and drops the exact note already typed', () => {
    expect(filterHistory(HISTORY, 'grab')).toEqual(['Grab food']);
    expect(filterHistory(HISTORY, 'กาแฟเย็น')).toEqual([]);
  });
});

describe('completion', () => {
  const vocab = buildVocabulary([...HISTORY, 'เต็มถัง ด่วน']);

  it('finishes a whole past note that starts with the input', () => {
    expect(completion(HISTORY, vocab, 'ข้าวม')).toBe('ันไก่');
    expect(completion(HISTORY, vocab, 'gr')).toBe('ab food');
  });

  it('falls back to finishing the current word', () => {
    expect(completion(HISTORY, vocab, 'ซื้อ เต็')).toBe('มถัง');
  });

  it('suggests nothing for empty input, a finished note, or no match', () => {
    expect(completion(HISTORY, vocab, '')).toBe('');
    expect(completion(HISTORY, vocab, 'กาแฟเย็น')).toBe('');
    expect(completion(HISTORY, vocab, 'zzz')).toBe('');
  });
});
