import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { db } from '../db/db';
import { setSetting } from '../db/settings';
import { accountForBank, findSlipEntry, makeAccount } from '../db/slips';
import { addTransactionOnce } from '../db/transactions';
import type { Category, Settings } from '../db/types';
import { isMakeOutgoing, parseMakeNotification } from './makeNotification';
import { CATEGORY_PALETTE } from './palette';
import { isUnclearScb, parseScbNotification } from './scbNotification';
import { arrivedRightAfter, sameSurnameInitial } from './slip/check';
import { uuid } from './uuid';

/** App-local Android plugin (NotificationReaderPlugin.java): K PLUS, MAKE and SCB notifications queued while away. */
interface NotificationReaderPlugin {
  checkAccess(): Promise<{ granted: boolean }>;
  openSettings(): Promise<void>;
  take(): Promise<{ items: BankNotification[] }>;
  acknowledge(options: { ids: string[] }): Promise<void>;
  getSpeak(): Promise<{ on: boolean }>;
  setSpeak(options: { on: boolean }): Promise<{ on: boolean }>;
  addListener(event: 'queued', cb: () => void): Promise<PluginListenerHandle>;
}
const NotificationReader = registerPlugin<NotificationReaderPlugin>('NotificationReader');

export interface BankNotification {
  id: string;
  /** Android package that posted it; missing on ones queued by older versions (K PLUS only then). */
  app?: string;
  /** When the bank app posted it (epoch ms): the time the money moved. */
  time: number;
  title: string;
  text: string;
}

export const kplusSupported = () => Capacitor.getPlatform() === 'android';
export const kplusAccessGranted = async () => (await NotificationReader.checkAccess()).granted;
export const openKPlusAccessSettings = () => NotificationReader.openSettings();
/** Calls back as soon as a bank notification is queued while the app is running. */
export const onBankNotificationQueued = (cb: () => void) => NotificationReader.addListener('queued', cb);

/**
 * Saying the amount aloud when money comes in. Kept on the Android side, which speaks while the app is
 * closed (MoneyIn.java repeats the wording rules below, in makeNotification.ts and in scbNotification.ts: change both).
 */
export const moneyInVoiceOn = async () => (await NotificationReader.getSpeak()).on;
/** Turning it on speaks an example. Returns the new state: still off when the phone has no Thai voice. */
export const setMoneyInVoice = async (on: boolean) => (await NotificationReader.setSpeak({ on })).on;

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

const isMake = (n: BankNotification) => n.app === 'com.kasikornbank.makebykbank';
const isScb = (n: BankNotification) => n.app === 'com.scb.phone';
const parseNotification = (n: BankNotification) =>
  (isMake(n) ? parseMakeNotification : isScb(n) ? parseScbNotification : parseKPlusNotification)(n.title, n.text);
const fromNotification = (slipRef: string | undefined) => /^(kplus|make|scb):/.test(slipRef ?? '');

/** Records one notification as income. Returns true when an entry was added. */
export async function importBankNotification(n: BankNotification): Promise<boolean> {
  const income = parseNotification(n);
  if (!income) return false;
  const key = `${isMake(n) ? 'make' : isScb(n) ? 'scb' : 'kplus'}:${n.id}`;
  if (await findSlipEntry(key)) return false;
  // Already recorded: typed by hand (same amount within 15 minutes), or from the slip of the same
  // transfer (within 3 minutes: small repeated amounts minutes apart are separate transfers).
  // Don't add a second one; a hand-typed entry gets linked to the notification. K PLUS, MAKE and SCB are
  // separate accounts, so one's notification never stands in for the other's.
  const same = await db.transactions
    .where('datetime').between(n.time - 15 * 60_000, n.time + 15 * 60_000)
    .filter((t) => t.type === 'income' && t.amount === income.satang && !fromNotification(t.slipRef)
      && (!t.slipRef || Math.abs(t.datetime - n.time) <= 3 * 60_000))
    .first();
  if (same) {
    if (!same.slipRef) await db.transactions.update(same.id, { slipRef: key });
    return false;
  }
  const accounts = await db.accounts.toArray();
  const make = isMake(n) ? makeAccount(accounts) : undefined;
  const bank = accountForBank(accounts, isScb(n) ? '014' : '004');
  const into = make ?? (isMake(n) ? undefined : bank);
  // The user's own money moved into this account, already recorded as a transfer (typed by hand, or
  // from the slip of the same transfer): not income.
  if (into) {
    const moved = await db.transactions
      .where('datetime').between(n.time - 15 * 60_000, n.time + 15 * 60_000)
      .filter((t) => t.type === 'transfer' && t.accountId === into.id && t.amount === income.satang && !fromNotification(t.slipRef)
        && (!t.slipRef || Math.abs(t.datetime - n.time) <= 3 * 60_000))
      .first();
    if (moved) {
      if (!moved.slipRef) await db.transactions.update(moved.id, { slipRef: key });
      return false;
    }
  }
  // The user's own money, whose slip was read first and recorded as an expense: that entry is the transfer.
  // (Only between K PLUS and MAKE: SCB's wording for the sender isn't known yet.)
  const from = isMake(n) ? bank : isScb(n) ? undefined : makeAccount(accounts);
  if (into && from && from.id !== into.id) {
    const sent = await db.transactions
      .where('datetime').between(n.time - 3 * 60_000, n.time + 3 * 60_000)
      .filter((t) => t.type === 'expense' && !!t.maybeOwn && t.updatedAt === t.createdAt && t.amount === income.satang
        && t.paymentAccountId === from.id && arrivedRightAfter(t.datetime, n.time) && sameSurnameInitial(t.slipParty, income.from))
      .first();
    if (sent) {
      const { categoryId: _category, notExpense: _hidden, maybeOwn: _maybe, ...rest } = sent;
      await db.transactions.put({ ...rest, type: 'transfer', accountId: into.id, note: '', updatedAt: Date.now() });
      return false;
    }
  }
  const category = await incomeCategory();
  const saved = await addTransactionOnce({
    type: 'income',
    amount: income.satang,
    categoryId: category.id,
    paymentAccountId: into?.id ?? bank?.id ?? category.defaultAccountId,
    datetime: n.time,
    note: income.from ?? '',
    slipRef: key,
    ...(income.from && { slipParty: income.from }),
  });
  return saved.added;
}

let running = false;

/** Takes the queued notifications of the bank apps that are switched on and records the incoming money. Returns how many were added. */
export async function runBankImport(): Promise<number | undefined> {
  if (!kplusSupported() || running) return undefined;
  const setting = async <T,>(key: keyof Settings) => (await db.settings.get(key))?.value as T | undefined;
  const kplusOn = await setting<boolean>('kplusNotif');
  const makeOn = await setting<boolean>('makeNotif');
  const scbOn = await setting<boolean>('scbNotif');
  if (!kplusOn && !makeOn && !scbOn) return undefined;
  const makeSince = (await setting<number>('makeNotifSince')) ?? 0;
  const scbSince = (await setting<number>('scbNotifSince')) ?? 0;
  running = true;
  try {
    if (!(await kplusAccessGranted())) return undefined;
    const { items } = await NotificationReader.take();
    let added = 0;
    let failed = 0;
    const unknown: string[] = [];
    const makeUnknown: string[] = [];
    const scbUnknown: string[] = [];
    const processed: string[] = [];
    for (const n of items) {
      if (!(isMake(n) ? makeOn : isScb(n) ? scbOn : kplusOn)) continue; // stays queued
      try {
        if ((isMake(n) && n.time < makeSince) || (isScb(n) && n.time < scbSince)) {
          processed.push(n.id);
          continue;
        }
        if (await importBankNotification(n)) added += 1;
        else if (isMake(n)) {
          if (!parseNotification(n) && !isMakeOutgoing(n.title)) makeUnknown.push(`${n.title} · ${n.text}`.trim());
        } else if (isScb(n)) {
          if (isUnclearScb(n.title, n.text)) scbUnknown.push(`${n.title} · ${n.text}`.trim());
        } else if (!parseKPlusNotification(n.title, n.text) && !OUTGOING.test(n.title)) unknown.push(n.title);
        processed.push(n.id);
      } catch (error) {
        failed += 1;
        console.error('Failed to import a bank notification; it will be retried.', error);
      }
    }
    if (processed.length) await NotificationReader.acknowledge({ ids: processed });
    // Titles not recognised either way, kept so the wording can be learned later.
    if (unknown.length) {
      const prev = ((await db.settings.get('kplusUnknown'))?.value as string[] | undefined) ?? [];
      await setSetting('kplusUnknown', [...new Set([...prev, ...unknown])].slice(-20));
    }
    if (makeUnknown.length) {
      await setSetting('makeUnknown', [...new Set([...((await setting<string[]>('makeUnknown')) ?? []), ...makeUnknown])].slice(-20));
    }
    if (scbUnknown.length) {
      await setSetting('scbUnknown', [...new Set([...((await setting<string[]>('scbUnknown')) ?? []), ...scbUnknown])].slice(-20));
    }
    if (failed) throw new Error(`Failed to import ${failed} bank notification(s); they remain queued for retry.`);
    return added;
  } finally {
    running = false;
  }
}
