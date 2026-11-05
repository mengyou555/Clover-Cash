/** Square side of a stored photo icon: sharp at the largest avatar (56px) on a 3× screen. */
export const ICON_IMAGE_SIZE = 160;

/**
 * A picked photo → a small centre-cropped square as a data URL (a few KB), so it can live in the
 * icon field and travel with backups. WebP where supported, JPEG otherwise.
 */
export async function photoToIcon(file: File, size = ICON_IMAGE_SIZE): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('not an image'));
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    const webp = canvas.toDataURL('image/webp', 0.85);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The last emoji in typed text ("ข้าว🍜" → "🍜"), or undefined. Keeps multi-part emoji (flags, 👨‍🍳) whole. */
export function lastEmoji(text: string): string | undefined {
  const parts = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
  return parts.reverse().find((g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g));
}
