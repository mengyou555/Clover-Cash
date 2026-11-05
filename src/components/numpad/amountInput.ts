export type NumpadKey =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | '00' | '.' | 'backspace' | 'clear';

/** ฿9,999,999.99 is plenty for a single entry. */
const MAX_WHOLE_DIGITS = 7;
const MAX_DECIMALS = 2;

/**
 * Applies one numpad key to the amount string. Pure, so it is trivially testable.
 * The string is always a valid prefix of a number: "", "0.", "12.5", "1200".
 */
export function applyKey(value: string, key: NumpadKey): string {
  switch (key) {
    case 'clear':
      return '';
    case 'backspace':
      return value.slice(0, -1);
    case '.':
      if (value.includes('.')) return value;
      return value === '' ? '0.' : value + '.';
    case '00':
      return applyKey(applyKey(value, '0'), '0');
    default: {
      const [whole, frac] = value.split('.');
      if (frac !== undefined) {
        return frac.length >= MAX_DECIMALS ? value : value + key;
      }
      if (whole === '0') return key; // no leading zeros: "0" + "5" → "5"
      if (whole.length >= MAX_WHOLE_DIGITS) return value;
      return value + key;
    }
  }
}

/**
 * Cleans text typed with the phone's own keyboard into a valid amount string: digits and one ".",
 * at most 7 whole digits and 2 decimals. "," is always digit grouping and is dropped (deleting a 0 from
 * "1,000" leaves "1,00", which must read as 100, not 1.00).
 */
export function sanitizeAmount(raw: string): string {
  let s = raw.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50)).replace(/\s/g, '');
  s = s.replace(/[^\d.]/g, '');
  const [whole = '', ...rest] = s.split('.');
  const w = whole.replace(/^0+(?=\d)/, '').slice(0, MAX_WHOLE_DIGITS);
  return rest.length ? `${w || '0'}.${rest.join('').slice(0, MAX_DECIMALS)}` : w;
}

/** Maps a KeyboardEvent.key to a numpad key (physical keyboard support on PC). */
export function keyFromKeyboard(key: string): NumpadKey | 'save' | null {
  if (/^[0-9]$/.test(key)) return key as NumpadKey;
  switch (key) {
    case '.':
    case ',':
    case 'Decimal':
      return '.';
    case 'Backspace':
      return 'backspace';
    case 'Delete':
    case 'Escape':
      return 'clear';
    case 'Enter':
      return 'save';
    default:
      return null;
  }
}
