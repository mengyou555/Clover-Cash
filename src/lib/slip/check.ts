import { isMakeRef, type ParsedSlip } from './parse';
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
 * A slip from KBank's MAKE app: money going out of MAKE. Its references start "046…" (K PLUS: "016…");
 * the word "MAKE" on the slip also counts.
 */
export function isMakeSlip(qr: SlipQr | null | undefined, parsed: ParsedSlip): boolean {
  return qr?.kind === 'bank' ? isMakeRef(qr.ref) || (!!parsed.makeApp && qr.bank === '004' && !/^016/.test(qr.ref)) : !!parsed.makeApp;
}

/** The slip shows the user's own name on both sides: MAKE shortens the sender to "first name + initial". */
export function isOwnMakeTransfer(sender: string | undefined, receiver: string | undefined): boolean {
  if (!sender || !receiver || !/\S{3,}\s+[ก-ฮa-z]\.?$/i.test(sender)) return false;
  return partyKey(receiver).startsWith(partyKey(sender));
}

/**
 * The sender's printed initial fits the receiver's surname ("วิชญ์ ร" → "© nF รักดี"). Rare letters in a
 * first name are often misread, so this is a hint only: it needs other proof that the money is the user's own.
 */
export function surnameFits(sender: string | undefined, receiver: string | undefined): boolean {
  const initial = /\s([ก-ฮเ-ไa-z])\.?$/i.exec(sender?.trim() ?? '')?.[1];
  const words = receiver?.trim().split(/\s+/) ?? [];
  return !!initial && words.length > 1 && words[words.length - 1].toLowerCase().startsWith(initial.toLowerCase());
}

/** Both names end in a surname starting with the same letter; true when either name is unknown. */
export function sameSurnameInitial(a: string | undefined, b: string | undefined): boolean {
  const initial = (name: string | undefined) => (name?.trim().split(/\s+/) ?? []).at(-1)?.[0]?.toLowerCase();
  return !initial(a) || !initial(b) || initial(a) === initial(b);
}

/** Money sent at `sent` can be what arrived at `arrived`: within two minutes, allowing for clocks slightly apart. */
export const arrivedRightAfter = (sent: number, arrived: number) => arrived - sent >= -30_000 && arrived - sent <= 2 * 60_000;

/**
 * Only KBank slips are read (K PLUS and MAKE by KBank). Trusts the slip QR's sending bank; without a
 * QR, the printed sender must be KBank. E-wallet slips and a KBank account as the receiver (e.g.
 * TrueMoney → own KBank) don't count.
 */
export function isKBankSlip(qr: SlipQr | null | undefined, parsed: ParsedSlip): boolean {
  // A MAKE payment to a wallet or shop names it on the slip; the QR still proves it came from MAKE.
  if (qr?.kind === 'bank' && qr.bank === '004' && isMakeRef(qr.ref)) return true;
  if (parsed.wallet) return false;
  if (qr) return qr.kind === 'bank' && qr.bank === '004';
  return parsed.senderBank === '004';
}
