/**
 * The slip-verify "mini QR" printed on Thai bank-transfer slips. It holds no amount: only the
 * sending bank and the transaction reference a bank would need to look the transfer up.
 *
 * Bank layout (Thai Bankers' Association / BOT, as used by every bank app):
 *   00 { 00: "000001" (slip-verify API), 01: sending bank (3-digit BOT code), 02: transaction ref }
 *   51: "TH"
 *   91: CRC-16/CCITT-FALSE (4 hex) over everything before it, including "9104"
 * TrueMoney uses the same envelope with 00 { 00: "01", 01: "01", 02: event, 03: transaction id, 04: DDMMYYYY }.
 */
export interface SlipQr {
  kind: 'bank' | 'truemoney';
  /** BOT 3-digit sending-bank code ('' for TrueMoney). */
  bank: string;
  ref: string;
  /** The checksum matched. A QR that fails it was damaged or edited. */
  crcOk: boolean;
}

/** CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as 4 uppercase hex digits. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** "00" "06" "000001" … → { "00": "000001", … }; null if a length runs past the end. */
export function parseTlv(text: string): Record<string, string> | null {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < text.length) {
    if (i + 4 > text.length) return null;
    const id = text.slice(i, i + 2);
    const len = Number(text.slice(i + 2, i + 4));
    if (!/^\d{2}$/.test(id) || !Number.isInteger(len) || i + 4 + len > text.length) return null;
    out[id] = text.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}

/**
 * Reads a slip QR, or null when the QR is something else (a payment QR, a URL…).
 * Some bank apps drop leading zeros from the CRC ("…9104" + "9C3"), so a 1–3 digit tail is
 * left-padded before comparing rather than treated as damage.
 */
export function parseSlipQr(payload: string): SlipQr | null {
  const text = payload.trim();
  let body = text;
  let crcOk = false;
  // tail = how many CRC digits follow "9104" (0 = the value is missing: damaged).
  for (const tail of [4, 3, 2, 1, 0]) {
    const at = text.length - tail - 4;
    const crc = text.slice(at + 4);
    if (at > 0 && text.slice(at, at + 4) === '9104' && /^[0-9a-f]*$/i.test(crc)) {
      body = text.slice(0, at);
      crcOk = tail > 0 && crc16(text.slice(0, at + 4)) === crc.toUpperCase().padStart(4, '0');
      break;
    }
  }
  const top = parseTlv(body);
  const inner = top?.['00'] ? parseTlv(top['00']) : null;
  if (!top || !inner) return null;

  if (inner['00'] === '000001' && inner['01'] && inner['02']) {
    if (!/^\d{3}$/.test(inner['01'])) return null;
    return { kind: 'bank', bank: inner['01'], ref: inner['02'], crcOk: crcOk && top['51'] === 'TH' };
  }
  if (inner['00'] === '01' && inner['01'] === '01' && inner['03']) {
    return { kind: 'truemoney', bank: '', ref: inner['03'], crcOk };
  }
  return null;
}

/** Decodes the first QR code in an image (jsQR is loaded only when a slip is read). */
export async function decodeQr(image: ImageData): Promise<string | undefined> {
  const { default: jsQR } = await import('jsqr');
  return jsQR(image.data, image.width, image.height, { inversionAttempts: 'attemptBoth' })?.data || undefined;
}
