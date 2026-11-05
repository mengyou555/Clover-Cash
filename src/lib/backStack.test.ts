import { describe, expect, it } from 'vitest';
import { popBack, pushBack } from './backStack';

describe('backStack', () => {
  it('closes the most recently opened layer first', () => {
    const closed: string[] = [];
    const offEntry = pushBack(() => closed.push('entry'));
    const offSheet = pushBack(() => closed.push('sheet'));
    expect(popBack()).toBe(true);
    expect(closed).toEqual(['sheet']);
    offSheet();
    expect(popBack()).toBe(true);
    expect(closed).toEqual(['sheet', 'entry']);
    offEntry();
    expect(popBack()).toBe(false);
  });
});
