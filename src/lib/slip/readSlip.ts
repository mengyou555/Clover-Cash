import { decodeImage, pixels, thumbnail, toCanvas } from './image';
import { recognizeLines, stopOcr } from './ocr';
import { parseSlipText, type ParsedSlip } from './parse';
import { decodeQr, parseSlipQr, type SlipQr } from './qr';

export interface SlipReading {
  /** Small preview for the slip card. */
  thumb: string;
  /** The raw QR text, when the image had any QR. */
  qrText?: string;
  /** That QR read as a slip QR (null = not a slip QR). */
  qr?: SlipQr | null;
  parsed: ParsedSlip;
}

export class SlipCancelledError extends Error {
  readonly code = 'cancelled';
}

/** OCR works best around phone-screenshot width; bigger only costs time. */
const OCR_WIDTH = 1200;

/** QR first at a working size (fast), then at full size for small codes. */
async function findQr(img: Parameters<typeof toCanvas>[0]): Promise<string | undefined> {
  for (const width of [1000, 2000]) {
    const text = await decodeQr(pixels(toCanvas(img, width)));
    if (text) return text;
  }
  return undefined;
}

/**
 * Reads a slip image entirely on the device: its QR and its text. `progress` gets 0–1.
 * Aborting stops the OCR engine and rejects with SlipCancelledError.
 */
export async function readSlip(file: Blob, progress?: (fraction: number) => void, signal?: AbortSignal): Promise<SlipReading> {
  if (signal?.aborted) throw new SlipCancelledError();
  const cancelled = new Promise<never>((_, reject) => {
    signal?.addEventListener('abort', () => {
      stopOcr();
      reject(new SlipCancelledError());
    }, { once: true });
  });
  const work = (async () => {
    const img = await decodeImage(file);
    const thumb = thumbnail(img);
    progress?.(0.02);
    const qrText = await findQr(img);
    progress?.(0.05);
    const canvas = toCanvas(img, OCR_WIDTH);
    const lines = await recognizeLines(canvas, progress);
    let parsed = parseSlipText(lines);
    // Some slips' right-aligned amount is skipped by the layout pass: read again in sparse mode.
    if (!parsed.amount) parsed = { ...parsed, amount: parseSlipText(await recognizeLines(canvas, undefined, true)).amount };
    return { thumb, qrText, qr: qrText ? parseSlipQr(qrText) : undefined, parsed };
  })();
  return Promise.race([work, cancelled]);
}

/**
 * Gallery auto-import: reads a photo only if it carries a valid slip QR (a cheap check), so
 * ordinary photos never reach the OCR. null = not a slip.
 */
export async function readSlipIfQr(file: Blob): Promise<SlipReading | null> {
  const img = await decodeImage(file);
  const qrText = await findQr(img);
  const qr = qrText ? parseSlipQr(qrText) : null;
  if (!qr || !qr.crcOk) return null;
  const canvas = toCanvas(img, OCR_WIDTH);
  let parsed = parseSlipText(await recognizeLines(canvas));
  if (!parsed.amount) parsed = { ...parsed, amount: parseSlipText(await recognizeLines(canvas, undefined, true)).amount };
  return { thumb: thumbnail(img), qrText, qr, parsed };
}
