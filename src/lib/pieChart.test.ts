import { describe, expect, it } from 'vitest';
import { pieSlicePath } from './pieChart';

describe('pieSlicePath', () => {
  it('creates a clockwise quarter-slice', () => {
    expect(pieSlicePath(-90, 0, 100, 120)).toBe('M 120 120 L 120 20 A 100 100 0 0 1 220 120 Z');
  });

  it('uses the large-arc flag for slices over half the pie', () => {
    expect(pieSlicePath(-90, 180, 100, 120)).toContain('A 100 100 0 1 1');
  });
});
