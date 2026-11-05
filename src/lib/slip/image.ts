/** Anything drawable with a known size. */
type Drawable = ImageBitmap | HTMLImageElement;

/** Decodes an image file, honouring a photo's EXIF rotation. */
export async function decodeImage(blob: Blob): Promise<Drawable> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    // Older WebViews: fall back to an <img>.
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('not an image'));
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const sizeOf = (img: Drawable) => ('naturalWidth' in img ? [img.naturalWidth, img.naturalHeight] : [img.width, img.height]);

/** The image on a canvas no wider than `maxWidth` (never enlarged). */
export function toCanvas(img: Drawable, maxWidth: number): HTMLCanvasElement {
  const [w, h] = sizeOf(img);
  const scale = Math.min(1, maxWidth / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export const pixels = (canvas: HTMLCanvasElement): ImageData =>
  canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, canvas.width, canvas.height);

/** A small JPEG preview for the slip card (never stored). */
export function thumbnail(img: Drawable, height = 120): string {
  const [w, h] = sizeOf(img);
  const canvas = toCanvas(img, Math.round((w * height) / h));
  return canvas.toDataURL('image/jpeg', 0.7);
}
