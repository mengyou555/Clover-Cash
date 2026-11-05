import { Capacitor, registerPlugin } from '@capacitor/core';
import { db } from '../../db/db';
import { setSetting } from '../../db/settings';
import { accountForBank, findSlipEntry, lastEntryForParty } from '../../db/slips';
import { addTransaction, type NewTransaction } from '../../db/transactions';
import type { Category } from '../../db/types';
import { NEUTRAL } from '../palette';
import { uuid } from '../uuid';
import { isKBankSlip, isMakeSlip, slipKey, slipWarnings } from './check';
import { incomeCategory } from '../kplusIncome';
import { isTopUp, kbankDateFromRef, receiverOf, senderOf } from './parse';
import type { SlipReading } from './readSlip';

/** App-local Android plugin (SlipScanPlugin.java): new photos in the gallery. */
interface SlipScanPlugin {
  checkAccess(): Promise<{ granted: boolean }>;
  requestAccess(): Promise<{ granted: boolean }>;
  listSince(opts: { since: number; limit: number }): Promise<{ items: { path: string; added: number; mimeType?: string }[] }>;
}
const SlipScan = registerPlugin<SlipScanPlugin>('SlipScan');

export const autoScanSupported = () => Capacitor.getPlatform() === 'android';
export const requestPhotoAccess = async () => (await SlipScan.requestAccess()).granted;

export type ImportOutcome = 'saved' | 'inbox' | 'skipped';

/** The expense "อื่นๆ" (Other) category for slips from a new party; created if the user has none. */
async function otherExpenseCategory() {
  const expense = await db.categories.where('kind').equals('expense').toArray();
  const existing = expense.find((c) => c.name === 'อื่นๆ' && !c.archived);
  if (existing) return existing;
  const other: Category = { id: uuid(), name: 'อื่นๆ', icon: 'receipt', color: NEUTRAL, kind: 'expense', order: Math.max(0, ...expense.map((c) => c.order)) + 1, archived: false };
  await db.categories.add(other);
  return other;
}

/**
 * Files one slip: skipped when already recorded or waiting; saved straight away when the read is
 * clear and the other party was recorded before (same category, same payment method); otherwise
 * it waits in the inbox for the user.
 */
export async function importSlip(reading: SlipReading, now = Date.now(), fromInbox = false): Promise<ImportOutcome> {
  const { qr, parsed, qrText } = reading;
  // Only KBank slips are read; every other photo is left alone.
  if (!isKBankSlip(qr, parsed)) return 'skipped';
  const key = slipKey(qr, parsed.ref);
  if (!key || (await findSlipEntry(key))) return 'skipped';
  if (!fromInbox && (await db.slipInbox.where('key').equals(key).first())) return 'skipped';

  const qrDate = qr?.kind === 'bank' && qr.bank === '004' && qr.crcOk ? kbankDateFromRef(qr.ref, now) : undefined;
  const when = qrDate ?? (parsed.datetime?.sure ? parsed.datetime.ms : undefined);

  // MAKE by KBank → K PLUS: money coming into K PLUS, recorded as customer income.
  if (parsed.amount && isMakeSlip(qr, parsed)) {
    const at = when ?? now;
    const amount = parsed.amount.satang;
    // Already recorded from K PLUS's "money in" notification: keep that one.
    const fromNotification = await db.transactions
      .where('datetime').between(at - 3 * 60_000, at + 3 * 60_000)
      .filter((t) => t.type === 'income' && t.amount === amount && !!t.slipRef?.startsWith('kplus:'))
      .first();
    if (fromNotification) return 'skipped';
    const category = await incomeCategory();
    const accounts = await db.accounts.toArray();
    await addTransaction({
      type: 'income', amount: parsed.amount.satang, categoryId: category.id,
      paymentAccountId: accountForBank(accounts, '004')?.id ?? category.defaultAccountId,
      datetime: when ?? now, note: '', slipRef: key,
    });
    return 'saved';
  }

  // Expense if the receiver was paid before; income if the sender paid us before.
  const receiver = receiverOf(parsed);
  const sender = senderOf(parsed);
  const lastExpense = receiver ? await lastEntryForParty('expense', receiver.name) : undefined;
  const lastIncome = !lastExpense && sender ? await lastEntryForParty('income', sender.name) : undefined;
  const last = lastExpense ?? lastIncome;
  const category = last?.categoryId ? await db.categories.get(last.categoryId) : undefined;
  const suspicious = slipWarnings({ qrText, qr, parsed }, now).length > 0;

  // Saved straight away: a known party keeps its category; a new one goes to the expense "อื่นๆ"
  // (fix it later in History). Only an unreadable amount or a suspicious slip waits for the user.
  const known = category && !category.archived ? category : undefined;
  const fallback = known ? undefined : await otherExpenseCategory();
  const target = known ?? fallback;
  // Already typed in by hand (same amount within 15 minutes, no slip yet): link it, don't duplicate.
  if (parsed.amount && when !== undefined) {
    const amount = parsed.amount.satang;
    const typed = await db.transactions
      .where('datetime').between(when - 15 * 60_000, when + 15 * 60_000)
      .filter((t) => t.amount === amount && !t.slipRef)
      .first();
    if (typed) {
      await db.transactions.update(typed.id, { slipRef: key, ...(receiver && !typed.slipParty && { slipParty: receiver.name }) });
      return 'skipped';
    }
  }
  if (parsed.amount && target && !suspicious) {
    const type = lastIncome && known ? 'income' : 'expense';
    const party = (type === 'income' ? sender : receiver) ?? receiver ?? sender;
    const accounts = await db.accounts.toArray();
    const cashId = (await db.settings.get('cashAccountId'))?.value as string | undefined;
    const bank = type === 'expense' ? qr?.bank : receiver?.bank;
    const tx: NewTransaction = {
      type,
      amount: parsed.amount.satang,
      categoryId: target.id,
      paymentAccountId: (known && last?.paymentAccountId) || target.defaultAccountId || accountForBank(accounts, bank)?.id || cashId,
      datetime: when ?? now,
      note: (known && last?.note) || party?.name || '',
      slipRef: key,
      ...(party && { slipParty: party.name }),
      // A credit/wallet top-up only moves money: kept out of expense totals and stats.
      ...(type === 'expense' && (target.notExpense || isTopUp(target.name) || (known && last?.notExpense)) && { notExpense: true }),
    };
    await addTransaction(tx);
    return 'saved';
  }
  if (fromInbox) return 'inbox';
  await db.slipInbox.add({ id: uuid(), key, reading, addedAt: now });
  return 'inbox';
}

let running = false;

/**
 * Checks photos added since the last scan (Android, when turned on). Returns what was filed, or
 * undefined when it didn't run (off, no access, or already running).
 */
export async function runSlipScan(): Promise<{ saved: number; inbox: number } | undefined> {
  if (!autoScanSupported() || running) return undefined;
  const enabled = (await db.settings.get('slipAutoScan'))?.value as boolean | undefined;
  if (!enabled) return undefined;
  running = true;
  try {
    if (!(await SlipScan.checkAccess()).granted) return undefined;
    let since = ((await db.settings.get('slipScanSince'))?.value as number | undefined) || Date.now() - 86_400_000;
    const { items } = await SlipScan.listSince({ since, limit: 15 });
    const { readSlipIfQr } = await import('./readSlip');
    const result = { saved: 0, inbox: 0 };
    // Slips left waiting from before: file them by today's rules (saved ones leave the inbox).
    for (const item of await db.slipInbox.toArray()) {
      const outcome = await importSlip(item.reading as SlipReading, Date.now(), true);
      if (outcome !== 'inbox') await db.slipInbox.delete(item.id);
      if (outcome === 'saved') result.saved += 1;
    }
    for (const item of items) {
      let read = false;
      try {
        const blob = await (await fetch(Capacitor.convertFileSrc(item.path))).blob();
        const reading = await readSlipIfQr(blob);
        read = reading !== null;
        if (reading) {
          const outcome = await importSlip(reading);
          if (outcome !== 'skipped') result[outcome] += 1;
        }
      } catch {
        // An unreadable photo is skipped; the scan goes on.
      }
      // A brand-new photo may still have been half-written: only mark it checked once it's 2 minutes
      // old (or was read fine), so the next scan retries it. Already-filed slips are skipped by key.
      if (!read && Date.now() - item.added < 120_000) break;
      since = Math.max(since, item.added);
      await setSetting('slipScanSince', since);
    }
    return result;
  } finally {
    running = false;
  }
}
