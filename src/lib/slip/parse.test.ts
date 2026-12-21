import { describe, expect, it } from 'vitest';
import { banksInLine } from './banks';
import { counterparty, parseSlipText, slipDateTime, type OcrLine } from './parse';

const L = (text: string, height = 30, conf = 93): OcrLine => ({ text, height, conf });
const NOW = new Date(2026, 9, 10, 12, 0).getTime(); // 10 Oct 2026, noon
const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min).getTime();

// Tesseract (tha+eng) output for slips laid out like each bank's (see scratch slips), incl. its quirks:
// "จํานวน" with a split sara am, the ↓ arrow read as "ง", mixed-case masks.
const KBANK = [
  L('K+ K PLUS', 40), L('โอนเงินสําเร็จ', 55), L('10 ต.ค. 69 09:41 น.', 30), L('นาย สมชาย ใจดี', 44), L('ธ.กสิกรไทย', 36),
  L('XXX-X-X1234-x', 28, 88), L('ง', 46, 64), L('ร้านป้าแดง ข้าวมันไก่', 44, 91), L('ธ.ไทยพาณิชย์', 36), L('XXX-X-X5678-X', 28, 53),
  L('เลขที่รายการ:                      015283094112ATF01234', 54, 90), L('จํานวน:                              1,250.00 บาท', 56, 94),
  L('ค่าธรรมเนียม:                                      0.00 บาท', 33), L('สแกนตรวจสอบสลิป', 26, 96),
];
const SCB = [
  L('SCB SCB EASY', 40), L('โอนเงินสําเร็จ', 55), L('09 ต.ค. 2569 - 08:05', 30), L('รหัสอ้างอิง: 202610090805123456', 29),
  L('จาก                               นางสาว สมหญิง รักดี', 43), L('XXX-Xxx123-4', 28, 81),
  L('ไปยัง                                              การไฟฟ้านครหลวง', 57), L('ธนาคารกรุงไทย', 45), L('XXX-X-X9876-x', 28, 88),
  L('จํานวนเงิน                                                   845.50', 61), L('ผู้รับเงินสามารถสแกน QR code นี้เพื่อตรวจ', 35), L('สอบสถานะการโอนเงิน', 33),
];
const KTB = [
  L('Krungthai กรุงไทย', 63), L('โอนเงินสําเร็จ', 55), L('รหัสอ้างอิง                         202610081942KTB0098', 46),
  L('นาย ใจดี มีสุข', 55), L('กรุงไทย', 45), L('XXX-X-XX123-4', 28, 90), L('นางสาว มะลิ ขาวสะอาด', 34), L('กสิกรไทย', 36),
  L('XXX-X-XX567-8', 28, 89), L('จํานวนเงิน                                         89.00 บาท', 46),
  L('ค่าธรรมเนียม                                      0.00 บาท', 33), L('วันที่ทํารายการ                  08 ต.ค. 2569 - 19:42', 54),
];
const BBL = [
  L('Bangkok Bank', 53), L('Transfer successful', 46), L('08 Oct 26, 12:30', 35), L('From                         MR. SOMCHAI JAIDEE', 32, 89),
  L('Bangkok Bank XXX-X-XX111-2', 38), L('To                             LINE MAN WONGNAI', 32), L('Kasikornbank XXX-X-XX222-3', 29),
  L('Amount                                    3,000.00 THB', 48), L('Fee                                                   0.00 THB', 32),
  L('Reference                        20261008123000BBL55', 34),
];

describe('parseSlipText', () => {
  it('reads a KBank-style slip', () => {
    const p = parseSlipText(KBANK, NOW);
    expect(p.amount).toEqual({ satang: 125000, sure: true });
    // The KBank reference 015283094112… = day 283, 09:41:12 (exact, from the reference).
    expect(p.datetime).toEqual({ ms: at(2026, 10, 10, 9, 41) + 12_000, sure: true });
    expect(p.ref).toBe('015283094112ATF01234');
    expect(p.parties).toEqual([
      { name: 'นาย สมชาย ใจดี', bank: '004', role: undefined },
      { name: 'ร้านป้าแดง ข้าวมันไก่', bank: '014', role: undefined },
    ]);
    expect(p.senderBank).toBe('004');
    expect(counterparty(p, 'expense')?.name).toBe('ร้านป้าแดง ข้าวมันไก่');
    expect(counterparty(p, 'income')?.name).toBe('นาย สมชาย ใจดี');
  });

  it('reads an SCB-style slip (labelled parties, 4-digit Buddhist year, sender bank from the header)', () => {
    const p = parseSlipText(SCB, NOW);
    expect(p.amount).toEqual({ satang: 84550, sure: true });
    expect(p.datetime).toEqual({ ms: at(2026, 10, 9, 8, 5), sure: true });
    expect(p.ref).toBe('202610090805123456');
    expect(p.parties.map((x) => [x.name, x.role, x.bank])).toEqual([
      ['นางสาว สมหญิง รักดี', 'from', undefined],
      ['การไฟฟ้านครหลวง', 'to', '006'],
    ]);
    expect(p.senderBank).toBe('014');
  });

  it('reads a Krungthai-style slip (date at the bottom, fee line ignored)', () => {
    const p = parseSlipText(KTB, NOW);
    expect(p.amount).toEqual({ satang: 8900, sure: true });
    expect(p.datetime).toEqual({ ms: at(2026, 10, 8, 19, 42), sure: true });
    expect(p.ref).toBe('202610081942KTB0098');
    expect(p.parties.map((x) => [x.name, x.bank])).toEqual([['นาย ใจดี มีสุข', '006'], ['นางสาว มะลิ ขาวสะอาด', '004']]);
    expect(p.senderBank).toBe('006');
  });

  it('reads an English Bangkok Bank slip (2-digit Gregorian year)', () => {
    const p = parseSlipText(BBL, NOW);
    expect(p.amount).toEqual({ satang: 300000, sure: true });
    expect(p.datetime).toEqual({ ms: at(2026, 10, 8, 12, 30), sure: true });
    expect(p.ref).toBe('20261008123000BBL55');
    expect(p.parties.map((x) => [x.name, x.bank, x.role])).toEqual([
      ['MR. SOMCHAI JAIDEE', '002', 'from'],
      ['LINE MAN WONGNAI', '004', 'to'],
    ]);
    expect(p.senderBank).toBe('002');
  });

  it('survives a misread month and picks the reading nearest today (not sure)', () => {
    const p = parseSlipText([L('10 ด.ค. 69 09:41 น.'), L('จำนวน 50.00 บาท')], NOW);
    expect(p.datetime).toEqual({ ms: at(2026, 10, 10, 9, 41), sure: false });
  });

  it('handles a dotted time and a missing year', () => {
    const p = parseSlipText([L('10 ต.ค. 09.41 น.'), L('จำนวนเงิน 99.00 บาท')], NOW);
    expect(p.datetime).toEqual({ ms: at(2026, 10, 10, 9, 41), sure: false });
    expect(p.amount?.satang).toBe(9900); // "09.41 น." is a time, not an amount
  });

  it('reads numeric dates and Thai digits', () => {
    const p = parseSlipText([L('วันที่ 09/10/2569 เวลา 14:21'), L('จำนวนเงิน ๑,๒๓๔.๕๖ บาท')], NOW);
    expect(p.datetime?.ms).toBe(at(2026, 10, 9, 14, 21));
    expect(p.amount).toEqual({ satang: 123456, sure: true });
  });

  it('takes a label from the line above, and an unlabelled headline amount by size', () => {
    expect(parseSlipText([L('จำนวนเงิน'), L('1,234.56 บาท', 40)], NOW).amount).toEqual({ satang: 123456, sure: true });
    expect(parseSlipText([L('โอนเงินสำเร็จ', 50), L('500.00', 80), L('ค่าธรรมเนียม 0.00', 30)], NOW).amount).toEqual({ satang: 50000, sure: false });
  });

  it('never picks a fee, a zero, or a dotted date', () => {
    expect(parseSlipText([L('ค่าธรรมเนียม 25.00 บาท'), L('วันที่ 09.10.2569')], NOW).amount).toBeUndefined();
  });

  it('returns nothing it cannot find', () => {
    expect(parseSlipText([L('hello world')], NOW)).toEqual({ amount: undefined, datetime: undefined, ref: undefined, parties: [], senderBank: undefined, bankMentions: [] });
  });
});

describe('banksInLine', () => {
  it('finds banks by Thai and English names', () => {
    expect(banksInLine('ธ.กสิกรไทย')).toEqual(['004']);
    expect(banksInLine('Kasikornbank XXX-X-XX222-3')).toEqual(['004']);
    expect(banksInLine('K+ K PLUS')).toEqual(['004']);
    expect(banksInLine('ธนาคารกรุงเทพ')).toEqual(['002']);
    expect(banksInLine('ธนาคารไทยพาณิชย์')).toEqual(['014']);
  });

  it('ignores look-alikes: references, shop names, the city', () => {
    expect(banksInLine('202610081942KTB0098')).toEqual([]);
    expect(banksInLine('ร้านสมชายพาณิชย์')).toEqual([]);
    expect(banksInLine('เขตบางรัก กรุงเทพมหานคร')).toEqual([]);
  });
});

describe('non-bank slips', () => {
  it('recognises an e-wallet slip, and gives no "no QR" warning for it', async () => {
    const { slipWarnings } = await import('./check');
    const p = parseSlipText([L('TrueMoney Wallet', 40), L('ชำระเงินสำเร็จ'), L('ยอดชำระ 59.00 บาท', 40), L('10 ต.ค. 69 12:01')], NOW);
    expect(p.wallet).toBe('TrueMoney');
    expect(p.amount?.satang).toBe(5900);
    expect(slipWarnings({ parsed: p }, NOW)).toEqual([]);
  });
  it('TrueMoney: an unreadable month with a full Buddhist year keeps the printed day', () => {
    const now = new Date(2026, 9, 29, 4, 20).getTime();
    const p = parseSlipText([L('truemoney', 40), L('1,000.00', 60), L('วันที่ทํารายการ            19 A.A. 2569 18:58:35')], now);
    expect(new Date(p.datetime!.ms)).toEqual(new Date(2026, 9, 19, 18, 58, 35));
    expect(p.datetime!.sure).toBe(false);
  });
});

describe('MAKE by KBank slips (OCR output of real slips)', () => {
  const now = new Date(2026, 11, 22, 5, 0).getTime();
  const read = (lines: string[]) => parseSlipText(lines.map((text) => ({ text, conf: 80, height: 30 })), now);

  it('reads a shop payment', () => {
    const p = read(['ชําระเงินสําเร็จ               maQaKe', '20 ธ.ค. 2569 06:23      by KBank', 'ng ร', '   0 5790-%', 'ง,', 'รักษ์ไต เมดิคอล', 'XXX=-X-XXXXXX3150-X', '200.00 vn', 'ค่าธรรมเนียม', '0.00 บาท', 'เลขที่รายการ: 046354509eu6h1qiBu8E', 'รหัสร้านคํา: KB000001792427']);
    expect(p).toMatchObject({ makeApp: true, amount: { satang: 20000 } });
    expect(counterparty(p, 'expense')?.name).toBe('รักษ์ไต เมดิคอล');
    expect(slipDateTime('0463545o9eu6h1qiBu8E', p.datetime, now)).toEqual({ ms: new Date(2026, 11, 20, 6, 23).getTime(), sure: true });
  });
  it('joins a receiver name on two lines, and survives an unreadable date', () => {
    const p = read(['ชําระเงินสําเร็จ               maQaKe', 'by KBank', '215.0. 2569 20:14', 'ng ร', '  POXSEXDT90-X', 'CREDIT', 'REPAYMENT', 'XXX=X-XXXXXX7908-X', '4,306.83 vn', 'ค่าธรรมเนียม   ฟู', '0.00 บาท    สแกนเพื่อตรวจสอบ', 'เลขที่รายการ: 04635550912ไ1ส88๑อนุไทา', 'รหัสอ้างอิง 1: SPL7MP746WLE', 'รหัสอ้างอิง 2: 062693']);
    expect(p.amount?.satang).toBe(430683);
    expect(counterparty(p, 'expense')?.name).toBe('CREDIT REPAYMENT');
    expect(slipDateTime('0463555o9f2ld88eoyim', p.datetime, now)?.ms).toBe(new Date(2026, 11, 21, 20, 14).getTime());
  });
});
