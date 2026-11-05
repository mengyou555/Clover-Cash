/**
 * Thai banks by their Bank of Thailand code (the code a slip QR carries), with the words a slip
 * uses for them. Thai keys match anywhere in a space-free line; short Latin keys only as whole
 * words, so a reference like "…KTB0098" or a name can't turn into a bank by accident.
 */
interface Bank {
  th: string;
  en: string;
  thaiKeys: string[];
  latinKeys: string[];
}

export const BANKS: Record<string, Bank> = {
  '002': { th: 'กรุงเทพ', en: 'Bangkok Bank', thaiKeys: ['ธนาคารกรุงเทพ', 'ธ.กรุงเทพ', 'กรุงเทพ', 'บัวหลวง'], latinKeys: ['bangkok bank', 'bualuang', 'bbl'] },
  '004': { th: 'กสิกรไทย', en: 'Kasikornbank', thaiKeys: ['กสิกร'], latinKeys: ['kasikorn', 'kasikornbank', 'kbank', 'k plus', 'k+'] },
  '006': { th: 'กรุงไทย', en: 'Krungthai', thaiKeys: ['กรุงไทย'], latinKeys: ['krungthai', 'krung thai', 'ktb'] },
  '017': { th: 'ซิตี้แบงก์', en: 'Citibank', thaiKeys: ['ซิตี้แบงก์', 'ซิตี้'], latinKeys: ['citibank', 'citi'] },
  '011': { th: 'ทีทีบี', en: 'ttb', thaiKeys: ['ทีทีบี', 'ทหารไทย', 'ธนชาต'], latinKeys: ['ttb', 'tmb', 'thanachart'] },
  '014': { th: 'ไทยพาณิชย์', en: 'SCB', thaiKeys: ['ไทยพาณิชย์'], latinKeys: ['scb', 'siam commercial'] },
  '022': { th: 'ซีไอเอ็มบี ไทย', en: 'CIMB Thai', thaiKeys: ['ซีไอเอ็มบี'], latinKeys: ['cimb'] },
  '024': { th: 'ยูโอบี', en: 'UOB', thaiKeys: ['ยูโอบี'], latinKeys: ['uob'] },
  '025': { th: 'กรุงศรี', en: 'Krungsri', thaiKeys: ['กรุงศรี'], latinKeys: ['krungsri', 'ayudhya', 'kma'] },
  '030': { th: 'ออมสิน', en: 'GSB', thaiKeys: ['ออมสิน'], latinKeys: ['gsb', 'mymo'] },
  '033': { th: 'อาคารสงเคราะห์', en: 'GHB', thaiKeys: ['อาคารสงเคราะห์', 'ธอส'], latinKeys: ['ghb'] },
  '034': { th: 'ธ.ก.ส.', en: 'BAAC', thaiKeys: ['ธ.ก.ส', 'ธกส', 'เพื่อการเกษตร'], latinKeys: ['baac'] },
  '066': { th: 'อิสลามแห่งประเทศไทย', en: 'Islamic Bank', thaiKeys: ['อิสลาม'], latinKeys: ['ibank', 'islamic bank'] },
  '067': { th: 'ทิสโก้', en: 'TISCO', thaiKeys: ['ทิสโก้'], latinKeys: ['tisco'] },
  '069': { th: 'เกียรตินาคินภัทร', en: 'KKP', thaiKeys: ['เกียรตินาคิน'], latinKeys: ['kkp', 'kiatnakin'] },
  '070': { th: 'ไอซีบีซี', en: 'ICBC Thai', thaiKeys: ['ไอซีบีซี'], latinKeys: ['icbc'] },
  '071': { th: 'ไทยเครดิต', en: 'Thai Credit', thaiKeys: ['ไทยเครดิต'], latinKeys: ['thai credit'] },
  '073': { th: 'แลนด์ แอนด์ เฮ้าส์', en: 'LH Bank', thaiKeys: ['แลนด์แอนด์เฮ้าส์'], latinKeys: ['lh bank', 'lhb'] },
  '098': { th: 'ธพว.', en: 'SME D Bank', thaiKeys: ['ธพว'], latinKeys: ['sme d bank', 'smed'] },
};

/** "กสิกรไทย" / "Kasikornbank"; TrueMoney (no bank code) and unknown codes get a generic label. */
export function bankName(code: string, lang: 'th' | 'en'): string {
  const bank = BANKS[code];
  if (bank) return lang === 'th' ? bank.th : bank.en;
  if (!code) return 'TrueMoney';
  return lang === 'th' ? `ธนาคาร ${code}` : `Bank ${code}`;
}

const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Bank codes mentioned in one line of slip text (usually zero or one). */
export function banksInLine(line: string): string[] {
  // "กรุงเทพมหานคร" / "กรุงเทพฯ" in an address is the city, not Bangkok Bank.
  const flat = squash(line).replace(/กรุงเทพมหานคร|กรุงเทพฯ/g, '');
  const lower = ` ${line.toLowerCase().replace(/\s+/g, ' ')} `;
  return Object.entries(BANKS)
    .filter(([, b]) =>
      b.thaiKeys.some((k) => flat.includes(squash(k))) ||
      b.latinKeys.some((k) => new RegExp(`(^|[^a-z0-9])${escape(k)}(?=$|[^a-z0-9])`).test(lower)))
    .map(([code]) => code);
}

/** True when an account's name points at this bank (to pre-pick the account a slip was paid from). */
export function accountMatchesBank(accountName: string, code: string): boolean {
  return banksInLine(accountName).includes(code);
}
