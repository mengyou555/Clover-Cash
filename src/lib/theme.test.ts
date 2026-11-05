import { describe, expect, it } from 'vitest';
import { PALETTES } from './theme';

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('theme sets', () => {
  for (const p of PALETTES.filter((p) => p.light)) {
    for (const mode of ['light', 'dark'] as const) {
      it(`${p.key} ${mode}: readable text`, () => {
        const v = p[mode]!;
        const bad: string[] = [];
        for (const bg of ['--surface', '--surface-2'] as const) {
          for (const fg of ['--text', '--muted', '--income', '--expense', '--asset', '--liability'] as const) {
            const r = ratio(v[fg], v[bg]);
            if (r < 4.5) bad.push(`${fg} on ${bg} ${r.toFixed(2)}`);
          }
          // Accent is used for icons, buttons and short labels: large-text level.
          if (ratio(v['--accent'], v[bg]) < 3) bad.push(`--accent on ${bg} ${ratio(v['--accent'], v[bg]).toFixed(2)}`);
        }
        if (ratio(v['--on-accent'], v['--accent']) < 4.5) bad.push(`on-accent ${ratio(v['--on-accent'], v['--accent']).toFixed(2)}`);
        expect(bad).toEqual([]);
      });
    }
  }
});
