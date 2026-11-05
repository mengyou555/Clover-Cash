import { describe, expect, it } from 'vitest';
import { isKBankSlip, partyKey, slipKey, slipWarnings } from './check';
import type { ParsedSlip } from './parse';

const NOW = new Date(2026, 9, 10, 12, 0).getTime();
const parsed = (p: Partial<ParsedSlip> = {}): ParsedSlip => ({ parties: [], bankMentions: [], ...p });
const qr = { kind: 'bank' as const, bank: '004', ref: 'ABC12345', crcOk: true };

describe('slipWarnings', () => {
  it('warns when there is no QR, or a QR that is not a valid slip QR', () => {
    expect(slipWarnings({ parsed: parsed() }, NOW)).toEqual([{ kind: 'noQr' }]);
    expect(slipWarnings({ qrText: 'https://x', qr: null, parsed: parsed() }, NOW)).toEqual([{ kind: 'badQr' }]);
    expect(slipWarnings({ qrText: 'x', qr: { ...qr, crcOk: false }, parsed: parsed() }, NOW)).toEqual([{ kind: 'badQr' }]);
  });

  it('says nothing for a consistent slip (and never says "genuine")', () => {
    expect(slipWarnings({ qrText: 'x', qr, parsed: parsed({ senderBank: '004', bankMentions: ['004', '014'] }) }, NOW)).toEqual([]);
  });

  it('flags a QR from another bank than the sender block', () => {
    expect(slipWarnings({ qrText: 'x', qr: { ...qr, bank: '014' }, parsed: parsed({ senderBank: '004' }) }, NOW))
      .toEqual([{ kind: 'bankMismatch', qrBank: '014' }]);
  });

  it('without a known sender bank, only flags when several banks were read and none match', () => {
    expect(slipWarnings({ qrText: 'x', qr, parsed: parsed({ bankMentions: ['006'] }) }, NOW)).toEqual([]);
    expect(slipWarnings({ qrText: 'x', qr, parsed: parsed({ bankMentions: ['006', '014'] }) }, NOW))
      .toEqual([{ kind: 'bankMismatch', qrBank: '004' }]);
  });

  it('flags a slip already recorded, and one dated in the future', () => {
    const future = parsed({ datetime: { ms: NOW + 2 * 86_400_000, sure: true }, senderBank: '004' });
    expect(slipWarnings({ qrText: 'x', qr, parsed: future, duplicateAt: 123 }, NOW)).toEqual([
      { kind: 'duplicate', at: 123 },
      { kind: 'futureDate' },
    ]);
    // A few minutes ahead is just clock drift.
    expect(slipWarnings({ qrText: 'x', qr, parsed: parsed({ datetime: { ms: NOW + 5 * 60_000, sure: true } }) }, NOW)).toEqual([]);
  });
});

describe('slipKey / partyKey', () => {
  it('keys a slip by QR bank + reference, else by the printed reference', () => {
    expect(slipKey(qr, 'IGNORED')).toBe('004:ABC12345');
    expect(slipKey({ kind: 'truemoney', bank: '', ref: 'txn1', crcOk: true }, undefined)).toBe('tmn:TXN1');
    expect(slipKey(null, 'ref99xx1234')).toBe('ocr:REF99XX1234');
    expect(slipKey(undefined, undefined)).toBeUndefined();
  });

  it('matches the same party with or without title and spacing', () => {
    expect(partyKey('นางสาว สมหญิง  รักดี')).toBe(partyKey('สมหญิง รักดี'));
    expect(partyKey('MR. SOMCHAI JAIDEE')).toBe(partyKey('Somchai Jaidee'));
    expect(partyKey('ร้านป้าแดง ข้าวมันไก่')).not.toBe(partyKey('ร้านป้าแดง'));
  });
});

describe('isKBankSlip', () => {
  it('accepts a KBank QR, or a printed KBank sender when there is no QR', () => {
    expect(isKBankSlip(qr, parsed())).toBe(true);
    expect(isKBankSlip(undefined, parsed({ senderBank: '004' }))).toBe(true);
  });
  it('rejects other banks, TrueMoney, and a KBank receiver', () => {
    expect(isKBankSlip({ ...qr, bank: '014' }, parsed())).toBe(false);
    expect(isKBankSlip({ kind: 'truemoney', bank: '', ref: 'x', crcOk: true }, parsed())).toBe(false);
    expect(isKBankSlip(undefined, parsed({ wallet: 'TrueMoney', senderBank: '004' }))).toBe(false);
    expect(isKBankSlip(undefined, parsed({ bankMentions: ['004'] }))).toBe(false);
  });
});
