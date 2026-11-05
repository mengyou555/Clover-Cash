import { Capacitor } from '@capacitor/core';
import { formatExportDateTime } from './datetime';
import type { Cell, SheetData } from './exportData';

const MONEY_FMT = '#,##0.00';
/** Real, sortable date cells; Gregorian so every spreadsheet app reads them the same way. */
const DATE_FMT = 'dd/mm/yyyy hh:mm';

/** Local wall-clock time → Excel serial date (days since 1899-12-30), with no timezone drift. */
export function toExcelSerial(ms: number): number {
  const d = new Date(ms);
  const utc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
  return (utc - Date.UTC(1899, 11, 30)) / 86_400_000;
}

/** Builds an .xlsx file (real date and number cells, localized headers, column widths, totals). */
export async function toXlsx(sheets: SheetData[]): Promise<Blob> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  for (const s of sheets) {
    const body = [s.header, ...s.rows, ...(s.footer ? [[], ...s.footer] : [])];
    const ws = XLSX.utils.aoa_to_sheet(
      body.map((row) => row.map((c) => (typeof c === 'string' || c === null ? c : null))),
    );
    // Second pass: typed cells with number formats.
    body.forEach((row, r) =>
      row.forEach((c, col) => {
        if (c === null || typeof c === 'string') return;
        const ref = XLSX.utils.encode_cell({ r, c: col });
        ws[ref] = 'date' in c
          ? { t: 'n', v: toExcelSerial(c.date), z: DATE_FMT }
          : { t: 'n', v: c.baht, z: MONEY_FMT };
      }),
    );
    ws['!cols'] = s.widths.map((wch) => ({ wch }));
    if (s.rows.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s.rows.length, c: s.header.length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, s.name);
  }

  const data = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
  return new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const csvCell = (c: Cell): string => {
  if (c === null) return '';
  if (typeof c !== 'string') return 'date' in c ? formatExportDateTime(c.date) : c.baht.toFixed(2);
  return /[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c;
};

/** CSV of one sheet, UTF-8 with BOM so Excel shows Thai text correctly. */
export function toCsv(sheet: SheetData): Blob {
  const omit = new Set(sheet.csvOmit);
  const lines = [sheet.header, ...sheet.rows, ...(sheet.footer ? [[], ...sheet.footer] : [])].map((row) =>
    row.filter((_, i) => !omit.has(i)).map((c) => csvCell(c)).join(','),
  );
  return new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Saves a file the right way per platform:
 *  - Android (Capacitor): write to the app cache and open the share sheet (LINE, Drive, email…),
 *    because the WebView ignores <a download> for blob URLs.
 *  - Browser / PWA / Electron: a normal download (Electron shows its Save dialog).
 * Resolves false if the user dismissed the share sheet.
 */
export async function saveFile(blob: Blob, filename: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: filename,
      data: await blobToBase64(blob),
      directory: Directory.Cache,
    });
    try {
      await Share.share({ title: filename, files: [uri] });
      return true;
    } catch {
      return false; // share sheet dismissed
    }
  }
  downloadBlob(blob, filename);
  return true;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
