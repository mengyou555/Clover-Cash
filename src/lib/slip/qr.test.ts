import { describe, expect, it } from 'vitest';
import { crc16, parseSlipQr, parseTlv } from './qr';

// Published slip-verify sample (bank 002, ref 0002123123121200011, CRC 9C30).
const SAMPLE = '004000060000010103002021900021231231212000115102TH91049C30';

const tag = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;
const build = (bank: string, ref: string) => {
  const body = tag('00', tag('00', '000001') + tag('01', bank) + tag('02', ref)) + tag('51', 'TH') + '9104';
  return body + crc16(body);
};

describe('slip QR', () => {
  it('computes CRC-16/CCITT-FALSE like the published sample', () => {
    expect(crc16(SAMPLE.slice(0, -4))).toBe('9C30');
  });

  it('reads the sending bank and reference', () => {
    expect(parseSlipQr(SAMPLE)).toEqual({ kind: 'bank', bank: '002', ref: '0002123123121200011', crcOk: true });
    expect(parseSlipQr(build('004', '015283094112ATF01234'))).toMatchObject({ bank: '004', ref: '015283094112ATF01234', crcOk: true });
  });

  it('accepts a CRC whose leading zero a bank app dropped', () => {
    let payload = '';
    for (let i = 0; !payload.endsWith('0', payload.length - 3) && i < 5000; i++) {
      const p = build('014', `2026100908051234${String(i).padStart(4, '0')}`);
      if (p.at(-4) === '0') payload = p;
    }
    expect(payload.at(-4)).toBe('0');
    const truncated = payload.slice(0, -4) + payload.slice(-3);
    expect(parseSlipQr(truncated)?.crcOk).toBe(true);
  });

  it('flags an edited or damaged QR through its checksum', () => {
    const edited = SAMPLE.replace('0002123123121200011', '0002123123121200099');
    expect(parseSlipQr(edited)).toMatchObject({ bank: '002', crcOk: false });
    expect(parseSlipQr(SAMPLE.slice(0, -4))?.crcOk).toBe(false); // CRC missing
  });

  it('reads TrueMoney slip QRs (lowercase CRC)', () => {
    const tmn = '00480002010102010203P2P0313TXN00012345670408250120249104b425';
    expect(parseSlipQr(tmn)).toEqual({ kind: 'truemoney', bank: '', ref: 'TXN0001234567', crcOk: true });
  });

  it('returns null for QRs that are not slip QRs', () => {
    expect(parseSlipQr('00020101021129370016A000000677010111011300668123456785802TH530376463041B6E')).toBeNull();
    expect(parseSlipQr('https://example.com/pay')).toBeNull();
    expect(parseSlipQr('')).toBeNull();
  });

  it('parses TLV and rejects lengths that run past the end', () => {
    expect(parseTlv('0002ab0103xyz')).toEqual({ '00': 'ab', '01': 'xyz' });
    expect(parseTlv('0009ab')).toBeNull();
  });
});
