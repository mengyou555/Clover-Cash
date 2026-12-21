/**
 * MAKE by KBank notifications, as seen on a real phone:
 *   in:  "💰 คุณได้รับเงิน ฿0.10" / "จาก <name> ด้วย ธนาคารกสิกรไทย"
 *   out: "💸 คุณโอน ฿600.00" / "ให้ <name>"
 * A few other likely money-in wordings are accepted too; anything unclear is left out (and shown in
 * Settings) instead of guessed.
 */
const INCOMING = /ได้รับ(?:เงิน|โอน|ยอด)|คุณได้รับ|เงินเข้า|รับเงิน|รับโอน|โอนเข้า|โอน(?:เงิน)?(?:มา)?(?:ให้|หา)คุณ|received|sent you|deposit/i;
const OUTGOING = /คุณ(?:ได้)?(?:โอน|จ่าย|ชำระ|ถอน|เติม)|ถอนเงิน|โอนออก|ชำระ|จ่าย|you(?:'ve| have)? (?:sent|paid|transferred)|withdraw|payment/i;
/** Promotions, requests, failures, and moves between the user's own pockets. */
const NOT_INCOME = /เงินคืน|cash\s?back|ย้ายเงิน|pocket|พ็อกเก็ต|กระเป๋า|สูงสุด|คูปอง|ลุ้น|ขอเงิน|เรียกเก็บ|ไม่สำเร็จ|fail/i;

export const isMakeOutgoing = (title: string) => OUTGOING.test(title);

/** Reads one MAKE notification; undefined when it isn't clearly money coming in. */
export function parseMakeNotification(title: string, text: string): { satang: number; from?: string } | undefined {
  const all = `${title}\n${text}`;
  if (!INCOMING.test(all) || OUTGOING.test(title) || NOT_INCOME.test(all)) return undefined;
  // MAKE writes satang even for whole baht; requiring them keeps out "รับ ฿50" style offers.
  const m = /฿\s*([\d,]+\.\d{2})(?!\d)/.exec(all) ?? /([\d,]+\.\d{2})\s*(?:บาท|THB)/i.exec(all);
  if (!m) return undefined;
  const satang = Math.round(Number(m[1].replace(/,/g, '')) * 100);
  if (!Number.isFinite(satang) || satang <= 0) return undefined;
  const from = (/(?:จาก|\bfrom)\s*([^\d\n฿]+?)(?:\s{2,}|\s*(?:จำนวน|วันที่|เข้าบัญชี|ด้วย\s)|\s*[\d฿]|\n|$)/i.exec(all)?.[1]
    ?? /^[^\p{L}]*(.+?)\s*โอน(?:เงิน)?(?:มา)?(?:ให้|หา)คุณ/u.exec(title)?.[1])?.trim();
  return { satang, ...(from && { from }) };
}
