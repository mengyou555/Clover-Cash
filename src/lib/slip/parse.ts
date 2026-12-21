import { banksInLine } from './banks';

/** One line of OCR output, top to bottom. */
export interface OcrLine {
  text: string;
  /** Tesseract's confidence, 0–100. */
  conf: number;
  /** Box height in px: the headline amount is usually the biggest text. */
  height: number;
}

export interface SlipParty {
  name: string;
  /** BOT code of the bank shown with this party, when recognised. */
  bank?: string;
  /** Labelled on the slip as the payer ("จาก", "From") or the payee ("ไปยัง", "To"). */
  role?: 'from' | 'to';
}

export interface ParsedSlip {
  amount?: { satang: number; sure: boolean };
  datetime?: { ms: number; sure: boolean };
  /** The reference number printed on the slip (used when the QR can't be read). */
  ref?: string;
  /** People/shops on the slip in order: normally the sender, then the receiver. */
  parties: SlipParty[];
  /** The bank whose app made the slip (= the sending bank), from its header or the sender block. */
  senderBank?: string;
  /** Every line that names a bank, by code (one entry per line). */
  bankMentions: string[];
  /** A non-bank slip (e-wallet / shop receipt) and whose it is, e.g. "TrueMoney". */
  wallet?: string;
  /** The word "MAKE" is on the slip, or its reference starts "046" (KBank's MAKE app). */
  makeApp?: boolean;
}

/** E-wallets and shops whose slips/receipts carry no bank slip-check QR. */
const WALLETS: [string, string[]][] = [
  ['TrueMoney', ['truemoney', 'ทรูมันนี่', 'true money']],
  ['ShopeePay', ['shopeepay', 'shopee pay', 'ช้อปปี้เพย์']],
  ['Rabbit LINE Pay', ['rabbit line pay', 'linepay', 'line pay', 'แรบบิท ไลน์ เพย์']],
  ['Dolfin', ['dolfin', 'ดอลฟิน']],
  ['AirPay', ['airpay']],
  ['GrabPay', ['grabpay', 'grab pay']],
  ['Lazada Wallet', ['lazada wallet', 'lazada']],
  ['K+ Shop / Merchant', ['ใบเสร็จรับเงิน', 'ใบกำกับภาษี', 'receipt', 'tax invoice']],
];

function findWallet(lines: string[]): string | undefined {
  const text = lines.join(' ').toLowerCase();
  const flatText = text.replace(/\s+/g, '');
  return WALLETS.find(([, keys]) => keys.some((k) => text.includes(k) || flatText.includes(k.replace(/\s+/g, ''))))?.[0];
}

// ── Text clean-up and fuzzy keyword matching ────────────────────────────────────────────────

/** Thai digits → Arabic; Tesseract's split "ํา" → "ำ"; invisible characters removed. */
export function normalizeLine(text: string): string {
  return text
    .replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50))
    .replace(/ํา/g, 'ำ')
    .replace(/[​-‍﻿]/g, '')
    .trim();
}

const flat = (s: string) => s.replace(/[\s:：.,\-]/g, '').toLowerCase();

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = keep;
    }
  }
  return prev[b.length];
}

/** `key` somewhere in `text`, ignoring spaces/punctuation; long keys may have one OCR slip per 5 letters. */
export function containsKey(text: string, key: string): boolean {
  const t = flat(text);
  const k = flat(key);
  if (!k) return false;
  if (t.includes(k)) return true;
  if (k.length < 5) return false;
  const max = Math.floor(k.length / 5);
  for (let i = 0; i < t.length; i++) {
    for (const w of [k.length - 1, k.length, k.length + 1]) {
      if (i + w <= t.length && editDistance(t.slice(i, i + w), k) <= max) return true;
    }
  }
  return false;
}

/** The line starts with one of these labels ("To LINE MAN", "ไปยัง การไฟฟ้า"); "Total" is not "To". */
function startsWithLabel(text: string, keys: string[]): boolean {
  const t = text.trim().toLowerCase();
  return keys.some((k) => (/^[a-z]/.test(k) ? new RegExp(`^${k}(?![a-z])`).test(t) : flat(t).startsWith(flat(k))));
}

const AMOUNT_KEYS = ['จำนวนเงิน', 'จำนวน', 'ยอดเงิน', 'ยอดโอน', 'ยอดชำระ', 'ชำระเงิน', 'ยอดรวม', 'amount', 'total'];
const NOT_AMOUNT_KEYS = ['ค่าธรรมเนียม', 'ธรรมเนียม', 'fee', 'คงเหลือ', 'balance', 'ส่วนลด', 'discount', 'cashback', 'คะแนน', 'point'];
const REF_KEYS = ['เลขที่รายการ', 'รหัสอ้างอิง', 'เลขที่อ้างอิง', 'หมายเลขอ้างอิง', 'เลขอ้างอิง', 'รหัสรายการ', 'หมายเลขรายการ', 'reference', 'transaction id', 'ref'];
const DATE_KEYS = ['วันที่', 'ทำรายการ', 'เวลา', 'date', 'time'];
const TO_LABELS = ['ไปยัง', 'ไปที่', 'ถึง', 'ผู้รับ', 'to', 'payee', 'recipient'];
const FROM_LABELS = ['จาก', 'ผู้โอน', 'ผู้ส่ง', 'from', 'payer', 'sender'];
const STATUS_WORDS = ['สำเร็จ', 'successful', 'success', 'completed', 'สแกน', 'ตรวจสอบ', 'qr'];

// ── Amount ──────────────────────────────────────────────────────────────────────────────────

const MAX_SATANG = 999_999_999; // the numpad's ฿9,999,999.99

function findAmount(lines: string[], meta: OcrLine[], now: number): ParsedSlip['amount'] {
  const today = new Date(now);
  const heights = meta.map((m) => m.height).filter((h) => h > 0).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 1;
  const found: { satang: number; score: number; conf: number; keyed: boolean }[] = [];

  lines.forEach((raw, i) => {
    // "1, 250 .00" → "1,250.00"
    const line = raw.replace(/(\d)\s*([.,])\s*(?=\d)/g, '$1$2');
    const re = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{1,7})\.(\d{2})(?![\d])/g;
    for (let m = re.exec(line); m; m = re.exec(line)) {
      const satang = Number(m[1].replace(/,/g, '')) * 100 + Number(m[2]);
      if (satang > MAX_SATANG) continue;
      const before = line.slice(0, m.index);
      const after = line.slice(m.index + m[0].length);
      // A number at the start of a line takes its label from the line above.
      const label = /[a-zก-๎]/i.test(before) ? before : `${lines[i - 1] ?? ''} ${before}`;
      const keyed = AMOUNT_KEYS.some((k) => containsKey(label, k));
      let score = keyed ? 5 : 0;
      if (NOT_AMOUNT_KEYS.some((k) => containsKey(label, k) || containsKey(after, k))) score -= 10;
      // "14.21 น." is a time, and any number on a date line ("09.10.2569") is part of the date.
      if (/^\s*น(\.|\s|$)/.test(after)) score -= 10;
      if (!keyed && (DATE_KEYS.some((k) => containsKey(label, k)) || dateInLine(line, today))) score -= 10;
      if (REF_KEYS.some((k) => containsKey(label, k))) score -= 10;
      if (/^\s*(บาท|thb|฿)/i.test(after) || /฿\s*$/.test(before)) score += 1;
      score += Math.max(-1, Math.min(3, ((meta[i]?.height ?? medianH) - medianH) / medianH * 2));
      if (satang === 0) score -= 10;
      found.push({ satang, score, conf: meta[i]?.conf ?? 0, keyed });
    }
  });

  found.sort((a, b) => b.score - a.score);
  const [best, second] = found;
  if (!best || best.score < 0) return undefined;
  const sure = best.keyed && best.conf >= 75 && (!second || second.score < best.score - 2 || second.satang === best.satang);
  return { satang: best.satang, sure };
}

// ── Date and time ───────────────────────────────────────────────────────────────────────────

/** Thai month abbreviations (dots removed) and full names, January first. */
const TH_MONTHS: [string, string][] = [
  ['มค', 'มกราคม'], ['กพ', 'กุมภาพันธ์'], ['มีค', 'มีนาคม'], ['เมย', 'เมษายน'], ['พค', 'พฤษภาคม'], ['มิย', 'มิถุนายน'],
  ['กค', 'กรกฎาคม'], ['สค', 'สิงหาคม'], ['กย', 'กันยายน'], ['ตค', 'ตุลาคม'], ['พย', 'พฤศจิกายน'], ['ธค', 'ธันวาคม'],
];
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Month indexes a Thai month token could be: exact first, else every nearest one (OCR slips). */
function thaiMonths(token: string): { months: number[]; exact: boolean } {
  const t = token.replace(/[.\s]/g, '');
  const exact = TH_MONTHS.findIndex(([abbr, full]) => t === abbr || t === full);
  if (exact >= 0) return { months: [exact], exact: true };
  let best = Infinity;
  let months: number[] = [];
  TH_MONTHS.forEach(([abbr, full], m) => {
    const d = Math.min(t.length <= 4 ? editDistance(t, abbr) : Infinity, t.length >= 5 ? editDistance(t, full) - 1 : Infinity);
    if (d < best) [best, months] = [d, [m]];
    else if (d === best) months.push(m);
  });
  return best <= 1 ? { months, exact: false } : { months: [], exact: false };
}

/** Years a written year could mean: "69" is Buddhist 2569 (= 2026) or Gregorian 2069; "2569" is 2026. */
function yearsFor(raw: string | undefined, now: Date): number[] {
  if (!raw) return [now.getFullYear(), now.getFullYear() - 1];
  const n = Number(raw);
  if (raw.length === 4) return [n > 2400 ? n - 543 : n];
  return [2500 + n - 543, 2000 + n];
}

const TIME_RE = /(?<![\d.,])([01]?\d|2[0-3])\s*([:.])\s*([0-5]\d)(?:\s*[:.]\s*([0-5]\d))?(?![\d])/;

interface DateHit { day: number; months: number[]; years: number[]; exact: boolean; hasYear: boolean; rest: string }

function dateInLine(line: string, now: Date): DateHit | undefined {
  const yearPart = '(?:[\\s,]*(\\d{4}|\\d{2})(?![\\d]|[:.]\\d))?';
  // 10 ต.ค. 69 · 09 ต. ค. 2569 · 9 ตุลาคม 2569 (the month is Thai letters with optional dots)
  const th = new RegExp(`(?<!\\d)(\\d{1,2})\\s*([\\u0E01-\\u0E4E]+(?:\\.\\s?[\\u0E01-\\u0E4E]+)*\\.?)${yearPart}`, 'g');
  for (let m = th.exec(line); m; m = th.exec(line)) {
    const { months, exact } = thaiMonths(m[2]);
    if (months.length && Number(m[1]) >= 1 && Number(m[1]) <= 31) {
      return { day: Number(m[1]), months, years: yearsFor(m[3], now), exact, hasYear: !!m[3], rest: line.slice(m.index + m[0].length) };
    }
  }
  // 08 Oct 26 · 8 October 2026 · Oct 08, 2026
  const en = new RegExp(`(?<!\\d)(\\d{1,2})\\s*(${EN_MONTHS.join('|')})[a-z]*\\.?${yearPart}`, 'i');
  const enFirst = new RegExp(`\\b(${EN_MONTHS.join('|')})[a-z]*\\.?\\s*(\\d{1,2})(?!\\d)${yearPart}`, 'i');
  let m = en.exec(line);
  if (m) return { day: Number(m[1]), months: [EN_MONTHS.indexOf(m[2].toLowerCase())], years: yearsFor(m[3], now), exact: true, hasYear: !!m[3], rest: line.slice(m.index + m[0].length) };
  m = enFirst.exec(line);
  if (m) return { day: Number(m[2]), months: [EN_MONTHS.indexOf(m[1].toLowerCase())], years: yearsFor(m[3], now), exact: true, hasYear: !!m[3], rest: line.slice(m.index + m[0].length) };
  // 09/10/2569 (day first, as Thai slips write it)
  m = /(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})(?!\d)/.exec(line);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    return { day: Number(m[1]), months: [Number(m[2]) - 1], years: yearsFor(m[3], now), exact: true, hasYear: true, rest: line.slice(m.index + m[0].length) };
  }
  return undefined;
}

function findDateTime(lines: string[], now: number): ParsedSlip['datetime'] {
  const today = new Date(now);
  // Prefer a line that says it's the date ("วันที่ทำรายการ …"), else the first date on the slip.
  const order = lines.map((_, i) => i).sort((a, b) => Number(DATE_KEYS.some((k) => containsKey(lines[b], k))) - Number(DATE_KEYS.some((k) => containsKey(lines[a], k))));
  for (const i of order) {
    const hit = dateInLine(lines[i], today);
    if (!hit) continue;
    // Time: on the date line after the date, else on the next line. A "." time is only trusted there.
    let time = TIME_RE.exec(hit.rest);
    if (!time && lines[i + 1]) {
      const next = TIME_RE.exec(lines[i + 1]);
      if (next && next[2] === ':') time = next;
    }
    const [h, min, s] = time ? [Number(time[1]), Number(time[3]), Number(time[4] ?? 0)] : [today.getHours(), today.getMinutes(), 0];
    // Of all readings (month OCR ambiguity, BE/CE short year), take the one nearest to now;
    // a reading more than a day ahead counts ten times as far, since slips are of the past.
    const distance = (ms: number) => Math.abs(ms - now) * (ms > now + 86_400_000 ? 10 : 1);
    let best: number | undefined;
    for (const y of hit.years) for (const mon of hit.months) {
      if (hit.day > new Date(y, mon + 1, 0).getDate()) continue;
      const ms = new Date(y, mon, hit.day, h, min, s).getTime();
      if (best === undefined || distance(ms) < distance(best)) best = ms;
    }
    if (best === undefined) continue;
    return { ms: best, sure: hit.exact && hit.months.length === 1 && hit.hasYear && !!time };
  }
  // Last resort: "11 6.A.69 15:52" — the month is unreadable (artwork behind it), but day, short year
  // and time aren't. Take the month that puts it nearest today, and mark it as needing a check.
  for (const line of lines) {
    // The year may be short or full ("69" / "2569"); a full year must not be split into "25" + "69".
    const t = /(?<!\d)(\d{4}|\d{2})\s+([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?::([0-5]\d))?(?!\d)/.exec(line);
    if (!t) continue;
    // The day: a two-digit number before the year if there is one (stray single digits are misread
    // icons or month letters, "1  14%จัพ 69", "11 6.A.69"), else the first number.
    const nums = (line.slice(0, t.index).match(/\d+/g) ?? []).map(Number).filter((n) => n >= 1 && n <= 31);
    const day = nums.filter((n) => n >= 10).at(-1) ?? nums[0];
    if (day === undefined) continue;
    const m = [t[0], String(day), t[1], t[2], t[3]];
    const years = yearsFor(m[2], today).filter((y) => Math.abs(y - today.getFullYear()) <= 1);
    let best: number | undefined;
    for (const y of years) for (let mon = 0; mon < 12; mon++) {
      if (day < 1 || day > new Date(y, mon + 1, 0).getDate()) continue;
      const ms = new Date(y, mon, day, Number(m[3]), Number(m[4]), Number(t[4] ?? 0)).getTime();
      if (ms > now + 86_400_000) continue;
      if (best === undefined || now - ms < now - best) best = ms;
    }
    if (best !== undefined) return { ms: best, sure: false };
  }
  return undefined;
}

/**
 * KBank references carry the date and time: "0" + 2 digits + day-of-year (3) + HHMMSS, e.g.
 * 016284080902 = day 284, 08:09:02. The printed date can be unreadable over the slip's artwork; the
 * reference (from the QR, or the printed number) never is. Year: the one that puts it nearest now.
 */
export function kbankDateFromRef(ref: string | undefined, now = Date.now()): number | undefined {
  // MAKE's "046" references carry only the day (see slipDateTime).
  const m = ref && /^0(?!46)\d{2}(\d{3})(\d{2})(\d{2})(\d{2})/.exec(ref);
  if (!m) return undefined;
  const [day, h, min, s] = m.slice(1).map(Number);
  if (day < 1 || day > 366 || h > 23 || min > 59 || s > 59) return undefined;
  const y = new Date(now).getFullYear();
  const candidates = [y, y - 1].map((year) => new Date(year, 0, day, h, min, s).getTime()).filter((ms) => ms <= now + 86_400_000);
  return candidates.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0];
}

/** MAKE by KBank references: "046" + day of the year (3), then letters and digits without a time. */
export const isMakeRef = (ref: string | undefined) => /^046\d{3}/.test(ref ?? '');

/**
 * When the slip's money moved. KBank's QR reference beats the printed text, which may sit on artwork:
 * K PLUS puts the whole date and time in it, MAKE only the day, so its time comes from the text.
 */
export function slipDateTime(qrRef: string | undefined, printed: ParsedSlip['datetime'], now = Date.now()): ParsedSlip['datetime'] {
  if (!isMakeRef(qrRef)) {
    const ms = kbankDateFromRef(qrRef, now);
    return ms === undefined ? printed : { ms, sure: true };
  }
  const day = Number(qrRef!.slice(3, 6));
  if (day < 1 || day > 366) return printed;
  const time = printed ? new Date(printed.ms) : undefined;
  const y = new Date(now).getFullYear();
  const ms = [y, y - 1]
    .map((year) => new Date(year, 0, day, time?.getHours() ?? 12, time?.getMinutes() ?? 0).getTime())
    .find((x) => x <= now + 86_400_000);
  return ms === undefined ? printed : { ms, sure: !!time };
}

// ── Reference number ────────────────────────────────────────────────────────────────────────

function findRef(lines: string[]): string | undefined {
  for (let i = 0; i < lines.length; i++) {
    if (!REF_KEYS.some((k) => containsKey(lines[i], k))) continue;
    for (const text of [lines[i], lines[i + 1] ?? '']) {
      const tokens = text.match(/[A-Za-z0-9]{8,}/g)?.filter((tok) => /\d/.test(tok));
      if (tokens?.length) return tokens.at(-1)!.toUpperCase();
    }
  }
  return undefined;
}

// ── People / shops ──────────────────────────────────────────────────────────────────────────

/** A masked account or PromptPay id: "xxx-x-x1234-x", "XXX-XXX-1234", "x-xxxx-xxxxx-12-3". */
const MASK_RE = /(?:^|\s)([xX*•#\d][xX*•#\d-]{4,}[xX*•#\d])(?=\s|$)/;
const isMask = (tok: string) => (tok.match(/[xX*•#]/g)?.length ?? 0) >= 2 && /\d/.test(tok);

function stripLabels(text: string): string {
  const parts = text.split(/\s{2,}/).map((p) => p.trim()).filter(Boolean);
  // "จาก        นางสาว สมหญิง" → the name is the last column.
  const name = parts.length > 1 && startsWithLabel(parts[0], [...TO_LABELS, ...FROM_LABELS]) ? parts.at(-1)! : text.trim();
  return name
    .replace(/^(จาก|ไปยัง|ไปที่|ถึง|ผู้รับ|ผู้โอน|ผู้ส่ง|from|to|payee|payer)\s*[:：]?\s+/i, '')
    .replace(/[|•·]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A masked account read as letters ("OE XXI612 =X"): runs of X next to digits. */
const isMaskJunk = (text: string) =>
  (/[xXхХ]{2,}/.test(text) && /\d/.test(text)) ||
  // Digits with no Thai and no real lowercase word: an account/ID line read as letters.
  (/\d/.test(text) && !/[ก-ฮ]/.test(text) && !/[a-z]{3,}/.test(text));

function looksLikeName(text: string): boolean {
  const letters = text.match(/[a-zก-ฮ]/gi)?.length ?? 0;
  return letters >= 3 &&
    !banksInLine(text).length &&
    ![...AMOUNT_KEYS, ...REF_KEYS, ...DATE_KEYS, ...STATUS_WORDS, ...NOT_AMOUNT_KEYS].some((k) => containsKey(text, k));
}

function findParties(lines: string[]): { parties: SlipParty[]; firstNameLine: number } {
  const parties: SlipParty[] = [];
  let firstNameLine = lines.length;
  let prevAnchor = -1;
  let lastAnchor = -1;
  lines.forEach((line, i) => {
    const mask = MASK_RE.exec(line);
    if (!mask || !isMask(mask[1])) return;
    // The name: before the mask on this line, else the nearest name-like line above (max 3 up).
    let nameLine = -1;
    let name = '';
    const sameLine = stripLabels(line.slice(0, mask.index).replace(/\S*(bank|ธนาคาร|ธ\.)\S*/gi, ''));
    if (looksLikeName(sameLine) && !banksInLine(line.slice(0, mask.index)).length) [nameLine, name] = [i, sameLine];
    for (let j = i - 1; !name && j > Math.max(prevAnchor, i - 4); j--) {
      const candidate = stripLabels(lines[j]);
      if (!MASK_RE.test(lines[j]) && looksLikeName(candidate)) [nameLine, name] = [j, candidate];
    }
    prevAnchor = i;
    if (!name) return;
    firstNameLine = Math.min(firstNameLine, nameLine);
    const block = lines.slice(nameLine, i + 1);
    const bank = block.flatMap(banksInLine)[0];
    const labelled = lines.slice(Math.max(0, nameLine - 1), nameLine + 1);
    const role = labelled.some((l) => startsWithLabel(l, TO_LABELS)) ? 'to' : labelled.some((l) => startsWithLabel(l, FROM_LABELS)) ? 'from' : undefined;
    if (!parties.some((p) => p.name === name)) parties.push({ name, bank, role });
    lastAnchor = i;
  });
  // Only the receiver's masked account was read (the sender's is over artwork): the sender is the
  // name above the first bank line, before the receiver's block.
  if (parties.length === 1 && firstNameLine > 1) {
    const bankLine = lines.findIndex((l, i) => i < firstNameLine && banksInLine(l).length && l.replace(/\s/g, '').length <= 20);
    const above = bankLine > 0 ? stripLabels(lines[bankLine - 1]) : '';
    if (bankLine > 0 && looksLikeName(above) && !isMaskJunk(above) && above !== parties[0].name) {
      parties.unshift({ name: above, bank: banksInLine(lines[bankLine])[0], role: 'from' });
      parties[1].role ??= 'to';
      firstNameLine = bankLine - 1;
    }
  }
  // No masked account could be read (artwork behind it): anchor on the first bank line instead —
  // the sender's name sits just above it.
  if (parties.length === 0) {
    const bankLine = lines.findIndex((l) => banksInLine(l).length && l.replace(/\s/g, '').length <= 20);
    const above = bankLine > 0 ? stripLabels(lines[bankLine - 1]) : '';
    if (bankLine > 0 && looksLikeName(above) && !isMaskJunk(above)) {
      parties.push({ name: above, bank: banksInLine(lines[bankLine])[0] });
      firstNameLine = bankLine - 1;
      lastAnchor = bankLine;
    }
  }
  // Bill/shop payments (KBank "จ่ายบิล", "Payment to ShopeeFood") show the payee without a masked
  // account: take the first name-like line after the sender's block, before the amount.
  if (parties.length === 1 && lastAnchor >= 0) {
    for (let j = lastAnchor + 1; j < lines.length; j++) {
      if (AMOUNT_KEYS.some((k) => containsKey(lines[j], k))) break;
      const cleaned = stripLabels(lines[j].replace(/^.*?(payment to|จ่ายให้|ชำระให้)\s*/i, '')).replace(/^[^\p{L}]+/u, '');
      if (!cleaned || /^[\d\s-]+$/.test(cleaned) || isMaskJunk(lines[j]) || banksInLine(lines[j]).length || !looksLikeName(cleaned)) continue;
      // Drop an icon read as 1–2 stray characters ("BB แกร็บ…", "ฒิ ปตท.…") and trailing marks.
      const name = cleaned.replace(/^\S{1,2}\s+(?=\S{3,})/, '').replace(/[\s.\-–|]+$/, '');
      parties.push({ name, role: 'to' });
      break;
    }
  }
  return { parties, firstNameLine };
}

/**
 * MAKE slips: sender, masked account, receiver (one to three lines), masked account, amount. The thin
 * grey account numbers are read badly, so any line of digits without words counts as one; the receiver
 * is what stands between the last two.
 */
function makeParties(lines: string[]): SlipParty[] {
  const amountLine = lines.findIndex((l) => /(^|\s)[\d,]+\.\d{2}(?!\d)/.test(l) || containsKey(l, 'จำนวน'));
  const head = lines.slice(0, amountLine < 0 ? 0 : amountLine);
  const accounts = head.flatMap((l, i) => (isMaskJunk(l) && !/\d:\d\d/.test(l) ? [i] : []));
  const [first, last] = accounts.slice(-2);
  if (last === undefined) return [];
  const isName = (l: string) => (l.match(/[a-zก-ฮ]/gi)?.length ?? 0) >= 3 && !banksInLine(l).length;
  const receiver = head.slice(first + 1, last).filter(isName).slice(-3).map(stripLabels).join(' ');
  const sender = stripLabels(head[first - 1] ?? '');
  return [
    ...(sender ? [{ name: sender, bank: '004', role: 'from' as const }] : []),
    ...(receiver ? [{ name: receiver, role: 'to' as const }] : []),
  ];
}

/** A MAKE date that wasn't read for certain keeps only the printed "HH:MM"; the day comes from the QR. */
function makeDateTime(lines: string[], found: ParsedSlip['datetime'], now: number): ParsedSlip['datetime'] {
  if (found?.sure) return found;
  const time = lines.map((l) => /(?<![\d:])([01]?\d|2[0-3])\s?:\s?([0-5]\d)(?![\d:])/.exec(l)).find(Boolean);
  return time ? { ms: new Date(found?.ms ?? now).setHours(Number(time[1]), Number(time[2]), 0, 0), sure: false } : undefined;
}

// ── All together ────────────────────────────────────────────────────────────────────────────

/** Reads what it can from a slip's OCR lines. Every field is optional: slips differ by bank. */
export function parseSlipText(ocr: OcrLine[], now = Date.now()): ParsedSlip {
  const meta = ocr.filter((l) => l.text.trim());
  const lines = meta.map((l) => normalizeLine(l.text));
  const ref = findRef(lines);
  const makeApp = isMakeRef(ref) || /\bmake\b/i.test(lines.join(' '));
  const found = findParties(lines);
  const { firstNameLine } = found;
  const makeFound = makeApp ? makeParties(lines) : [];
  const parties = makeFound.length ? makeFound : found.parties;
  const bankMentions = lines.flatMap((l) => banksInLine(l).slice(0, 1));
  // The sending bank: the sender block's bank, else a bank named in the header (the app's own brand).
  // With a single party read we can't tell sender from receiver, so only the header counts then.
  const headerBank = lines.slice(0, firstNameLine).flatMap(banksInLine)[0];
  const senderBank = senderOf({ parties })?.bank ?? headerBank;
  const isKbank = senderBank === '004' || bankMentions.includes('004');
  const refDate = isKbank ? kbankDateFromRef(ref, now) : undefined;
  const printed = findDateTime(lines, now);
  return {
    amount: findAmount(lines, meta, now),
    datetime: refDate !== undefined ? { ms: refDate, sure: true } : makeApp ? makeDateTime(lines, printed, now) : printed,
    ref,
    parties,
    senderBank,
    bankMentions,
    ...(bankMentions.length === 0 || findWallet(lines.slice(0, 4)) ? { wallet: findWallet(lines) } : {}),
    ...(makeApp && { makeApp: true }),
  };
}


/** Who sent the money: the "From" party, else the first of two. */
export const senderOf = ({ parties }: Pick<ParsedSlip, 'parties'>): SlipParty | undefined =>
  parties.find((p) => p.role === 'from') ?? (parties.length > 1 && parties[0].role !== 'to' ? parties[0] : undefined);

/** Who received it: the "To" party, else the second. */
export const receiverOf = ({ parties }: Pick<ParsedSlip, 'parties'>): SlipParty | undefined =>
  parties.find((p) => p.role === 'to') ?? parties.find((p, i) => i > 0 && p.role !== 'from');

/** The other side of the entry: who was paid (expense, transfer) or who paid (income). */
export function counterparty(parsed: Pick<ParsedSlip, 'parties'>, type: string): SlipParty | undefined {
  return type === 'income' ? senderOf(parsed) : receiverOf(parsed);
}

/** Topping up credit or a wallet ("เติมเครดิต", "เติมเงิน", "top up"): money moved, not spent. */
export const isTopUp = (name: string) => /เติม\s*(เครดิต|เงิน)|top\s*-?\s*up/i.test(name);
