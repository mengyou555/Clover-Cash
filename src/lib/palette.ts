/**
 * Category colors: the validated 8-slot categorical palette (dark-surface steps). The ORDER is the
 * colour-blind-safety mechanism: adjacent slots pass CVD ΔE ≥ 8.4 and normal-vision ΔE ≥ 19.3 against
 * our card surface (#15181d). Assign slots in order; never generate a 9th hue.
 */
export const CATEGORY_PALETTE = [
  '#3987e5', // 1 blue
  '#d95926', // 2 orange
  '#199e70', // 3 aqua
  '#c98500', // 4 yellow
  '#d55181', // 5 magenta
  '#008300', // 6 green
  '#9085e9', // 7 violet
  '#e66767', // 8 red
] as const;

/** Bright, stable-by-category-order colors for small statistics chart segments. */
export const STATS_CHART_PALETTE = [
  '#ff706a',
  '#ff984a',
  '#ffd53f',
  '#93cf45',
  '#32c6a0',
  '#4f91e8',
  '#bb82db',
  '#e466a8',
] as const;

export const STATS_OTHER = '#b8bec8';

/** Neutral for "other"-type categories and anything past slot 8. */
export const NEUTRAL = '#898781';

/** The folded "อื่นๆ" donut segment: darker than NEUTRAL so the two never read as the same. */
export const FOLDED = '#4a4f57';
