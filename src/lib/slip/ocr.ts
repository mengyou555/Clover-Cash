import { Capacitor } from '@capacitor/core';
import type { LoggerMessage, Worker } from 'tesseract.js';
import type { OcrLine } from './parse';

/**
 * On-device OCR with Tesseract.js (Thai + English), served from the app's own ocr/ folder so it
 * works offline (see scripts/copy-ocr-assets.mjs). The engine loads on the first slip and is
 * released after a while unused, since it holds ~100 MB on a phone.
 */
export class OcrUnsupportedError extends Error {
  readonly code = 'unsupported';
}

const IDLE_MS = 90_000;
let worker: Promise<Worker> | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let onProgress: ((fraction: number) => void) | undefined;

const assets = () => new URL('ocr/', document.baseURI).href;

/** Me2 ships only the SIMD LSTM cores; every current WebView and browser has SIMD. */
async function coreFile(): Promise<string> {
  const { relaxedSimd, simd } = await import('wasm-feature-detect');
  if (await relaxedSimd()) return 'tesseract-core-relaxedsimd-lstm.wasm.js';
  if (await simd()) return 'tesseract-core-simd-lstm.wasm.js';
  throw new OcrUnsupportedError('WebAssembly SIMD is not available');
}

/** Tesseract's loading/recognising stages folded into one 0–1 progress value. */
function overall(m: LoggerMessage): number | undefined {
  const p = Number(m.progress) || 0;
  switch (m.status) {
    case 'loading tesseract core': return 0.05 + 0.15 * p;
    case 'loading language traineddata': return 0.2 + 0.1 * p;
    case 'initializing api': return 0.3;
    case 'recognizing text': return 0.3 + 0.7 * p;
    default: return undefined;
  }
}

function getWorker(): Promise<Worker> {
  if (worker) return worker;
  const starting = (async () => {
    const [mod, core] = await Promise.all([import('tesseract.js'), coreFile()]);
    // CommonJS package: bundlers expose the API on the default export (named exports may be missing).
    const T = mod.default ?? mod;
    const w = await T.createWorker(['tha', 'eng'], T.OEM.LSTM_ONLY, {
      workerPath: `${assets()}worker.min.js`,
      corePath: `${assets()}core/${core}`,
      langPath: `${assets()}lang`,
      // The files are local (or cached by the service worker); don't copy them into IndexedDB too.
      cacheMethod: 'none',
      // Android's APK packaging unzips ".gz" assets and drops the extension, so the APK holds
      // plain "tha.traineddata"; the web build serves the ".gz" as shipped.
      gzip: Capacitor.getPlatform() !== 'android',
      logger: (m) => {
        const fraction = overall(m);
        if (fraction !== undefined) onProgress?.(fraction);
      },
    });
    await w.setParameters({ tessedit_pageseg_mode: T.PSM.AUTO, preserve_interword_spaces: '1' });
    return w;
  })();
  worker = starting;
  starting.catch(() => {
    if (worker === starting) worker = undefined;
  });
  return starting;
}

/** Text lines of an image, top to bottom, with confidence and height. */
export async function recognizeLines(image: HTMLCanvasElement, progress?: (fraction: number) => void, sparse = false): Promise<OcrLine[]> {
  clearTimeout(idleTimer);
  onProgress = progress;
  try {
    const w = await getWorker();
    // AUTO follows the page layout; SPARSE_TEXT ('11') finds text blocks the layout pass skipped.
    await w.setParameters({ tessedit_pageseg_mode: (sparse ? '11' : '3') as never });
    const { data } = await w.recognize(image, {}, { text: false, blocks: true });
    return (data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) => p.lines.map((l) => ({ text: l.text, conf: l.confidence, height: l.bbox.y1 - l.bbox.y0 }))));
  } finally {
    onProgress = undefined;
    idleTimer = setTimeout(stopOcr, IDLE_MS);
  }
}

/** Frees the engine (also used to cancel a read in progress). */
export async function stopOcr(): Promise<void> {
  clearTimeout(idleTimer);
  const current = worker;
  worker = undefined;
  if (current) await (await current.catch(() => undefined))?.terminate();
}
