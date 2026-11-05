/**
 * Picks a font-size class by text length so big amounts (up to ฿9,999,999.99) never overflow.
 * `steps` are [maxChars, className] from largest font to smallest; `fallback` covers anything longer.
 */
export function fitText(text: string, steps: [number, string][], fallback: string): string {
  return steps.find(([max]) => text.length <= max)?.[1] ?? fallback;
}

export const FIT_HERO: [number, string][] = [[8, 'text-5xl'], [11, 'text-4xl'], [13, 'text-3xl']];
export const FIT_INPUT: [number, string][] = [[7, 'text-5xl'], [10, 'text-4xl']];
export const FIT_CARD: [number, string][] = [[9, 'text-2xl'], [12, 'text-xl']];
export const FIT_CENTER: [number, string][] = [[9, 'text-3xl'], [12, 'text-2xl']];
export const FIT_SMALL: [number, string][] = [[9, 'text-base'], [12, 'text-sm']];
