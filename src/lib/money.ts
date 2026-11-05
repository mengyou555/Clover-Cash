import type { Satang } from '../db/types';

/** "120.5" → 12050. Accepts the string produced by the numpad (digits with an optional "." and up to 2 decimals). */
export function toSatang(input: string): Satang {
  if (!input || input === '.') return 0;
  const [whole = '', frac = ''] = input.split('.');
  return Number(whole || '0') * 100 + Number(frac.padEnd(2, '0').slice(0, 2));
}

/** 12050 → "120.5", 12000 → "120", 7 → "0.07". The inverse of toSatang, for editing an entry on the numpad. */
export function satangToInput(value: Satang): string {
  const whole = Math.trunc(value / 100);
  const frac = String(value % 100).padStart(2, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/** Adds thousands separators to a numpad string while keeping what was typed: "1250.5" → "1,250.5", "3." → "3.". */
export function groupDigits(input: string): string {
  const [whole, frac] = input.split('.');
  const grouped = (whole || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}

const thb = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** 125050 → "฿1,250.5" (sign is the caller's choice via `signed`). */
export function formatBaht(value: Satang, opts: { signed?: boolean } = {}): string {
  const abs = thb.format(Math.abs(value) / 100);
  const sign = value < 0 ? '−' : opts.signed && value > 0 ? '+' : '';
  return `${sign}฿${abs}`;
}
