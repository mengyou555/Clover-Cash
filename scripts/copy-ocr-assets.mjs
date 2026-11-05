// Copies the OCR engine Me2 serves itself into public/ocr/, so reading a slip never needs the
// internet (Tesseract.js would otherwise download these from a CDN). Runs before dev and build.
//
// Only the LSTM cores are shipped (Me2 runs Tesseract in LSTM-only mode), and only the SIMD ones:
// src/lib/slip/ocr.ts picks relaxed-SIMD or SIMD itself, which every supported WebView/browser has.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  // Integer "best" LSTM models: the same accuracy class as tessdata_best, a fraction of the size.
  ['node_modules/@tesseract.js-data/tha/4.0.0_best_int/tha.traineddata.gz', 'lang/tha.traineddata.gz'],
  ['node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
];

let copied = 0;
for (const [from, to] of FILES) {
  const src = path.join(root, from);
  const dst = path.join(root, 'public', 'ocr', to);
  if (!existsSync(src)) {
    console.error(`copy-ocr-assets: missing ${from} (run npm install)`);
    process.exit(1);
  }
  if (existsSync(dst) && statSync(dst).size === statSync(src).size) continue;
  mkdirSync(path.dirname(dst), { recursive: true });
  copyFileSync(src, dst);
  copied += 1;
}
if (copied) console.log(`copy-ocr-assets: ${copied} file(s) copied to public/ocr`);
