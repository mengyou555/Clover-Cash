import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { SheetData } from './exportData';
import { toCsv, toExcelSerial, toXlsx } from './exportFile';

const sheet: SheetData = {
  name: 'รายการ',
  header: ['วันที่', 'หมวดหมู่', 'รายรับ (บาท)', 'บันทึกช่วยจำ'],
  rows: [[{ date: new Date(2026, 9, 7, 14, 35).getTime() }, 'ค่ารอบ', { baht: 1250.5 }, 'ลูกค้า "VIP", ทิปดี']],
  widths: [18, 18, 14, 30],
  footer: [[null, 'รวม', { baht: 1250.5 }, null]],
};

describe('toExcelSerial', () => {
  it('maps local wall-clock time without timezone drift', () => {
    expect(toExcelSerial(new Date(1900, 0, 1).getTime())).toBe(2);
    expect(toExcelSerial(new Date(2026, 9, 7, 12, 0).getTime()) % 1).toBeCloseTo(0.5);
  });
});

describe('toXlsx', () => {
  it('writes Thai headers, real dates with the full-date format, and money cells', async () => {
    const blob = await toXlsx([sheet]);
    const wb = XLSX.read(new Uint8Array(await blob.arrayBuffer()), { cellNF: true });
    const ws = wb.Sheets['รายการ'];
    expect(ws.A1.v).toBe('วันที่');
    expect(ws.A2.t).toBe('n');
    expect(ws.A2.z).toBe('dd/mm/yyyy hh:mm');
    expect(ws.C2).toMatchObject({ t: 'n', v: 1250.5, z: '#,##0.00' });
    expect(ws.B4.v).toBe('รวม'); // footer after a blank row
  });
});

describe('toCsv omit', () => {
  it('drops csvOmit columns', async () => {
    const text = await toCsv({ ...sheet, csvOmit: [1] }).text();
    expect(text.split('\r\n')[0]).toBe('วันที่,รายรับ (บาท),บันทึกช่วยจำ');
  });
});

describe('toCsv', () => {
  it('has a UTF-8 BOM, full dates and escaped quotes', async () => {
    const blob = toCsv(sheet);
    // Check raw bytes: Blob.text() strips the BOM while decoding.
    expect([...new Uint8Array(await blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = (await blob.text()).split('\r\n');
    expect(lines[0]).toBe('วันที่,หมวดหมู่,รายรับ (บาท),บันทึกช่วยจำ');
    expect(lines[1]).toBe('07/10/2026 14:35,ค่ารอบ,1250.50,"ลูกค้า ""VIP"", ทิปดี"');
  });
});
