/**
 * Real-slip check (opt-in): SLIP_DIR=<folder of KBank slips named by their reference> npx vitest run real
 * A KBank reference starts "0" + "1" + day-of-year (3) + HHMMSS, e.g. 016284080902 = day 284, 08:09:02,
 * which gives the true date/time to compare the OCR reading against. Year is taken as the current one.
 */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSlipText, type OcrLine } from './parse';

const dir = process.env.SLIP_DIR;

describe.skipIf(!dir)('real slips', () => {
  it('reads date, time and amount', async () => {
    const { createWorker, PSM } = await import('tesseract.js');
    const worker = await createWorker(['tha', 'eng'], 1, { langPath: path.resolve('public/ocr/lang'), cacheMethod: 'none', gzip: true });
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, preserve_interword_spaces: '1' });
    const files = readdirSync(dir!).filter((f) => /\.(jpe?g|png)$/i.test(f));
    const year = new Date().getFullYear();
    let bad = 0;
    for (const f of files) {
      const { data } = await worker.recognize(path.join(dir!, f), {}, { text: false, blocks: true });
      const lines: OcrLine[] = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text, conf: l.confidence, height: l.bbox.y1 - l.bbox.y0 }))));
      let p = parseSlipText(lines);
      if (!p.amount) {
        // Second pass, as the app does: sparse-text mode finds blocks the page layout skipped.
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        const { data: d2 } = await worker.recognize(path.join(dir!, f), {}, { text: false, blocks: true });
        await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
        const lines2: OcrLine[] = (d2.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((pp) => pp.lines.map((l) => ({ text: l.text, conf: l.confidence, height: l.bbox.y1 - l.bbox.y0 }))));
        p = { ...p, amount: parseSlipText(lines2).amount };
      }
      const m = /^01(\d{1})(\d{3})(\d{2})(\d{2})/.exec(f.slice(1)) ?? /^\d(\d{3})(\d{2})(\d{2})/.exec(f.slice(3));
      const ref = /^0\d{2}(\d{3})(\d{2})(\d{2})/.exec(f)!;
      const want = new Date(year, 0, Number(ref[1]), Number(ref[2]), Number(ref[3]));
      const got = p.datetime ? new Date(p.datetime.ms) : undefined;
      const ok = got && got.getMonth() === want.getMonth() && got.getDate() === want.getDate() && got.getHours() === want.getHours() && got.getMinutes() === want.getMinutes();
      if (!ok) bad++;
      if (!p.amount) console.log('NO AMOUNT lines:\n' + lines.map((l) => `  [h${l.height} c${Math.round(l.conf)}] ${l.text.trim()}`).join('\n'));
      void m;
      if (process.env.SLIP_LINES && f.startsWith(process.env.SLIP_LINES)) console.log(lines.map((l) => `  | ${l.text.trim()}`).join('\n'), JSON.stringify(p.parties));
      console.log(`${ok ? 'OK ' : 'BAD'} ${f}  want ${want.toLocaleString('en-GB')}  got ${got?.toLocaleString('en-GB') ?? '-'}  amount ${p.amount ? p.amount.satang / 100 : '-'}  to ${p.parties.find((x, i) => x.role === 'to' || i === 1)?.name ?? '?'}${ok ? '' : `\n     lines: ${lines.slice(0, 4).map((l) => l.text.trim()).join(' | ')}`}`);
    }
    await worker.terminate();
    expect(bad).toBe(0);
  }, 600_000);
});
