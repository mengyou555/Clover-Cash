import type { ParsedSlip } from './parse';
import type { SlipQr } from './qr';

/**
 * Offline red flags only. Nothing here can show that a slip is genuine; that takes the bank
 * (money actually arriving, or scanning the QR in a bank app), so the app never says "verified".
 */
export type SlipWarning =
  /** No slip-check QR: every Thai bank app prints one. */
  | { kind: 'noQr' }
  /** A QR that isn't a slip QR, or whose checksum fails (damaged or edited). */
  | { kind: 'badQr' }
  /** The QR's sending bank isn't the bank the slip shows. */
  | { kind: 'bankMismatch'; qrBank: string }
  /** This slip is already recorded (the entry's date/time). */
  | { kind: 'duplicate'; at: number }
  /** Dated in the future. */
  | { kind: 'futureDate' };

export interface SlipFacts {
  /** The decoded QR text, when there was any QR at all. */
  qrText?: string;
  /** The QR read as a slip QR (null = a QR, but not a slip one). */
  qr?: SlipQr | null;
  parsed: ParsedSlip;
  /** When an entry with this slip's key already exists. */
  duplicateAt?: number;
}

/** Up to ten minutes ahead is clock drift between phones, not a future slip. */
const FUTURE_SLACK = 10 * 60_000;

export function slipWarnings({ qrText, qr, parsed, duplicateAt }: SlipFacts, now = Date.now()): SlipWarning[] {
  const out: SlipWarning[] = [];
  // E-wallet and shop slips have no bank slip-check QR, so a missing QR is normal for them.
  if (!qrText) {
    if (!parsed.wallet) out.push({ kind: 'noQr' });
  }
  else if (!qr || !qr.crcOk) out.push({ kind: 'badQr' });

  // The QR names the SENDING bank. Compare it with the sender block / the app's own header when
  // those were read; otherwise only flag it when several bank names were read and none match,
  // since a single name may just be the receiver's bank.
  if (qr?.kind === 'bank' && qr.crcOk) {
    const known = parsed.senderBank;
    const mismatch = known ? known !== qr.bank : parsed.bankMentions.length >= 2 && !parsed.bankMentions.includes(qr.bank);
    if (mismatch) out.push({ kind: 'bankMismatch', qrBank: qr.bank });
  }
  if (duplicateAt !== undefined) out.push({ kind: 'duplicate', at: duplicateAt });
  if (parsed.datetime && parsed.datetime.ms > now + FUTURE_SLACK) out.push({ kind: 'futureDate' });
  return out;
}

/**
 * The key stored on an entry to recognise the same slip again: the QR's bank + reference, or the
 * printed reference when the QR couldn't be read. undefined when the slip has neither.
 */
export function slipKey(qr: SlipQr | null | undefined, printedRef: string | undefined): string | undefined {
  if (qr) return `${qr.kind === 'truemoney' ? 'tmn' : qr.bank}:${qr.ref.toUpperCase()}`;
  return printedRef ? `ocr:${printedRef.toUpperCase()}` : undefined;
}

/** "นางสาว สมหญิง  รักดี" and "สมหญิง รักดี" are the same party (titles, spaces and case ignored). */
export function partyKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(นางสาว|นาง|นาย|น\.ส\.|ด\.ช\.|ด\.ญ\.|mr\.?|mrs\.?|ms\.?|miss)\s*/, '')
    .replace(/[\s.,'"()-]/g, '');
}

/**
 * Only KBank slips are read (K PLUS, and MAKE by KBank transfers into K PLUS). Trusts the slip QR's
 * sending bank; without a QR, the printed sender must be KBank. E-wallet slips and a KBank account
 * as the receiver (e.g. TrueMoney → own KBank) don't count.
 */
/**
 * A slip from KBank's MAKE app. The user only moves money from MAKE into K PLUS, so it is money coming
 * in. MAKE references start "046…" (K PLUS: "016…"); the word "MAKE" on the slip also counts.
 */
export function isMakeSlip(qr: SlipQr | null | undefined, parsed: ParsedSlip): boolean {
  const ref = (qr?.kind === 'bank' ? qr.ref : undefined) ?? parsed.ref ?? '';
  return !!parsed.makeApp || /^046\d{3}/.test(ref);
}

export function isKBankSlip(qr: SlipQr | null | undefined, parsed: ParsedSlip): boolean {
  if (parsed.wallet) return false;
  if (qr) return qr.kind === 'bank' && qr.bank === '004';
  return parsed.senderBank === '004';
}
