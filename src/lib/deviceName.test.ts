import { describe, expect, it } from 'vitest';
import { isGenericDeviceName } from './deviceName';

describe('isGenericDeviceName', () => {
  it('rejects emulator and build names', () => {
    for (const n of ['sdk_gphone64_x86_64', 'generic_x86', 'Android Emulator', 'android']) expect(isGenericDeviceName(n)).toBe(true);
  });
  it('keeps real phone names', () => {
    for (const n of ['OPPO Reno12 F 5G', 'Galaxy A55 ของสมชาย', 'Android ของฉัน']) expect(isGenericDeviceName(n)).toBe(false);
  });
});
