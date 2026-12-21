import { beforeEach, expect, it, vi } from 'vitest';

const now = Date.now();
const photos = vi.hoisted(() => ({ items: [] as { path: string; added: number }[], reads: [] as string[] }));

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => 'android', convertFileSrc: (p: string) => p },
  registerPlugin: () => ({
    checkAccess: async () => ({ granted: true }),
    listSince: async ({ since }: { since: number }) => ({ items: photos.items.filter((i) => i.added > since) }),
  }),
}));
vi.mock('./readSlip', () => ({
  readSlipIfQr: async (blob: Blob) => {
    const name = await blob.text();
    photos.reads.push(name);
    if (!name.startsWith('slip')) return null;
    const ref = `016356052520${name}`;
    return {
      thumb: '', qrText: 'x', qr: { kind: 'bank', bank: '004', ref, crcOk: true },
      parsed: { amount: { satang: 163274, sure: true }, ref, parties: [{ name: 'ผู้โอน', bank: '004' }, { name: 'CREDIT' }], senderBank: '004', bankMentions: ['004'] },
    };
  },
}));

import { db } from '../../db/db';
import { setSetting } from '../../db/settings';
import { runSlipScan } from './autoImport';

const since = async () => (await db.settings.get('slipScanSince'))?.value;

beforeEach(async () => {
  await db.delete();
  await db.open();
  photos.reads.length = 0;
  vi.stubGlobal('fetch', async (path: string) => ({ blob: async () => new Blob([path]) }));
  await setSetting('slipAutoScan', true);
  await setSetting('slipScanSince', now - 300_000);
});

it('reads a slip straight away even when a fresh photo that is no slip came just before it', async () => {
  photos.items = [{ path: 'qr-photo', added: now - 20_000 }, { path: 'slipA', added: now - 10_000 }];
  expect(await runSlipScan()).toEqual({ saved: 1, inbox: 0 });
  // The photo may still be half-written, so it is tried again; the slip isn't.
  expect(await since()).toBe(now - 300_000);
  expect(await runSlipScan()).toEqual({ saved: 0, inbox: 0 });
  expect(photos.reads).toEqual(['qr-photo', 'slipA', 'qr-photo']);
  expect(await db.transactions.count()).toBe(1);
});

it('moves on past photos older than two minutes', async () => {
  photos.items = [{ path: 'old-photo', added: now - 200_000 }, { path: 'slipB', added: now - 100_000 }];
  expect(await runSlipScan()).toEqual({ saved: 1, inbox: 0 });
  expect(await since()).toBe(now - 100_000);
});
