import { Capacitor, registerPlugin } from '@capacitor/core';
import { db } from '../db/db';
import { setSetting } from '../db/settings';
import { accountForBank, findSlipEntry } from '../db/slips';
import { addTransaction } from '../db/transactions';
import type { Category } from '../db/types';
import { CATEGORY_PALETTE } from './palette';
import { uuid } from './uuid';

/** App-local Android plugin (NotificationReaderPlugin.java): K PLUS notifications queued while away. */
interface NotificationReaderPlugin {
  checkAccess(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  take(): Promise<{ items: KPlusNotification[] }>;
}
const NotificationReader = registerPlugin<NotificationReaderPlugin>('NotificationReader');

export interface KPlusNotification {
  id: string;
  /** When K PLUS posted it (epoch ms): the time the money moved. */
  time: number;
  title: string;
  text: string;
}

export const kplusSupported = () => Capacitor.getPlatform() === 'android';
export const kplusAccessGranted = async () => (await NotificationReader.checkAccess()).granted;
export const openKPlusAccessSettings = () => NotificationReader.openSettings();

/** The income category incoming transfers go to. */
export const KPLUS_CATEGORY = 'รายรับจากลูกค้า';

/** Money coming in ("เงินเข้า"); money going out ("รายการโอน/ถอน") is left to the slips. */
const INCOMING = /เงินเข้า|รับเงิน|รับโอน|โอนเข้า|received|deposit/i;
const OUTGOING = /โอน\s*\/\s*ถอน|ถอนเงิน|โอนออก|ชำระ|จ่าย|withdraw|payment/i;

export interface KPlusIncome {
  satang: number;
  /** The sender's name when the notification gives one. */
  from?: string;
}

/** Reads one K PLUS notification; undefined when it isn't money coming in. */
export function parseKPlusNotification(title: string, text: string): KPlusIncome | undefined {
  const all = `${title} ${text}`;
  if (!INCOMING.test(all) || OUTGOING.test(title)) return undefined;
  const m = /จำนวนเงิน\s*([\d,]+(?:\.\d{1,2})?)\s*บาท/.exec(text) ?? /([\d,]+\.\d{2})\s*(?:บาท|THB)/i.exec(text);
  if (!m) return undefined;
  const satang = Math.round(Number(m[1].replace(/,/g, '')) * 100);
  if (!Number.isFinite(satang) || satang <= 0) return undefined;
  const from = /จาก\s+([^\d\n]+?)(?:\s{2,}|\s+จำนวน|\s+วันที่|$)/.exec(text)?.[1]?.trim();
  return { satang, ...(from && { from }) };
}

/** The "รายรับจากลูกค้า" income category, created if missing. */
export async function incomeCategory(): Promise<Category> {
  const income = await db.categories.where('kind').equals('income').toArray();
  const existing = income.find((c) => c.name === KPLUS_CATEGORY && !c.archived);
  if (existing) return existing;
  const cat: Category = {
    id: uuid(), name: KPLUS_CATEGORY, icon: 'hand-coins', color: CATEGORY_PALETTE[0], kind: 'income',
    order: Math.max(0, ...income.map((c) => c.order)) + 1, archived: false,
  };
  await db.categories.add(cat);
  return cat;
}

/** Records one notification as income. Returns true when an entry was added. */
export async function importKPlusNotification(n: KPlusNotification): Promise<boolean> {
  const income = parseKPlusNotification(n.title, n.text);
  if (!income) return false;
  const key = `kplus:${n.id}`;
  if (await findSlipEntry(key)) return false;
  // Already recorded: typed by hand (same amount within 15 minutes), or from the slip of the same
  // transfer (within 3 minutes: small repeated amounts minutes apart are separate transfers).
  // Don't add a second one; a hand-typed entry gets linked to the notification.
  const same = await db.transactions
    .where('datetime').between(n.time - 15 * 60_000, n.time + 15 * 60_000)
    .filter((t) => t.type === 'income' && t.amount === income.satang && !t.slipRef?.startsWith('kplus:')
      && (!t.slipRef || Math.abs(t.datetime - n.time) <= 3 * 60_000))
    .first();
  if (same) {
    if (!same.slipRef) await db.transactions.update(same.id, { slipRef: key });
    return false;
  }
  const category = await incomeCategory();
  const accounts = await db.accounts.toArray();
  await addTransaction({
    type: 'income',
    amount: income.satang,
    categoryId: category.id,
    paymentAccountId: accountForBank(accounts, '004')?.id ?? category.defaultAccountId,
    datetime: n.time,
    note: income.from ?? '',
    slipRef: key,
    ...(income.from && { slipParty: income.from }),
  });
  return true;
}

let running = false;

/** Takes the queued K PLUS notifications and records the incoming money. Returns how many were added. */
export async function runKPlusImport(): Promise<number | undefined> {
  if (!kplusSupported() || running) return undefined;
  if (!((await db.settings.get('kplusNotif'))?.value as boolean | undefined)) return undefined;
  running = true;
  try {
    if (!(await kplusAccessGranted())) return undefined;
    const { items } = await NotificationReader.take();
    let added = 0;
    const unknown: string[] = [];
    for (const n of items) {
      try {
        if (await importKPlusNotification(n)) added += 1;
        else if (!parseKPlusNotification(n.title, n.text) && !OUTGOING.test(n.title)) unknown.push(n.title);
      } catch {
        // One bad notification never stops the rest.
      }
    }
    // Titles not recognised either way, kept so the wording can be learned later.
    if (unknown.length) {
      const prev = ((await db.settings.get('kplusUnknown'))?.value as string[] | undefined) ?? [];
      await setSetting('kplusUnknown', [...new Set([...prev, ...unknown])].slice(-20));
    }
    return added;
  } finally {
    running = false;
  }
}
