/**
 * SCB EASY notifications. The real wording hasn't been seen yet, so only text that is clearly money
 * coming in is accepted; anything else that mentions an amount is shown in Settings instead of guessed.
 * MoneyIn.java repeats these rules for the spoken amount: change both.
 */
const INCOMING = /เงินเข้า|เข้าบัญชี|ได้รับ(?:เงิน|โอน|ยอด)|รับเงิน|รับโอน|โอนเข้า|โอน(?:เงิน)?(?:มา)?(?:ให้|หา)คุณ|received|deposit|incoming/i;
/** Checked in the whole text: "โอนเงินเข้าบัญชี … สำเร็จ" is the user paying someone. */
const OUTGOING = /เงินออก|ถอน|โอนออก|หักบัญชี|ชำระ|จ่าย|เติมเงิน|สำเร็จ|โอนเงิน(?:ไป|เข้า|ให้(?!คุณ))|โอน(?:ไป|ให้(?!คุณ))|คุณ(?:ได้)?โอน|withdraw|payment|paid|transferred/i;
const NOT_INCOME = /เงินคืน|cash\s?back|สูงสุด|คูปอง|ลุ้น|ขอเงิน|เรียกเก็บ|fail|สินเชื่อ|กู้|โปรโมชั|รับสิทธิ์|พอยต์|point/i;
/** What is left in the account is not what came in. */
const BALANCE = /(?:คงเหลือ|ใช้ได้|ยอดเงินในบัญชี|available|balance)[^\d]{0,30}[\d,]+(?:\.\d+)?/gi;
const AMOUNT = /(?:฿|THB)\s*([\d,]+\.\d{2})(?!\d)|([\d,]+\.\d{2})\s*(?:บาท|บ\.|THB|฿)|(?:เงินเข้า|รับเงิน|รับโอน|โอนเข้า)\s*([\d,]+\.\d{2})(?!\d)/gi;

/** Reads one SCB notification; undefined when it isn't clearly money coming in. */
export function parseScbNotification(title: string, text: string): { satang: number; from?: string } | undefined {
  const all = `${title}\n${text}`;
  if (!INCOMING.test(all) || OUTGOING.test(all) || NOT_INCOME.test(all)) return undefined;
  const amounts = new Set([...all.replace(BALANCE, ' ').matchAll(AMOUNT)]
    .map((m) => Math.round(Number((m[1] ?? m[2] ?? m[3]).replace(/,/g, '')) * 100)));
  if (amounts.size !== 1) return undefined; // none, or no telling which one came in
  const [satang] = amounts;
  if (!Number.isFinite(satang) || satang <= 0) return undefined;
  const from = /จาก\s*(?!บัญชี|บ\/ช)([^\d\n฿]+?)(?:\s{2,}|\s*(?:จำนวน|วันที่|เข้า|บัญชี|ผ่าน|เมื่อ|ด้วย\s)|\s*[\d฿]|\n|$)/i.exec(all)?.[1]?.trim();
  return { satang, ...(from && { from }) };
}

/** Mentions money but was neither recorded nor clearly money going out: worth showing to the user. */
export function isUnclearScb(title: string, text: string): boolean {
  const all = `${title}\n${text}`;
  return /\d/.test(all) && /บาท|บ\.|฿|THB/i.test(all) && !parseScbNotification(title, text) && (INCOMING.test(all) || !OUTGOING.test(all));
}
