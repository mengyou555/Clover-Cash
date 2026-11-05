import { describe, expect, it } from 'vitest';
import { parseTime } from './notifications';

describe('parseTime', () => {
  it('parses and clamps "HH:mm"', () => {
    expect(parseTime('21:00')).toEqual({ hour: 21, minute: 0 });
    expect(parseTime('07:45')).toEqual({ hour: 7, minute: 45 });
    expect(parseTime('99:99')).toEqual({ hour: 23, minute: 59 });
    expect(parseTime('')).toEqual({ hour: 21, minute: 0 });
  });
});
