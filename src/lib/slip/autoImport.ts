import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { db } from '../../db/db';
import { setSetting } from '../../db/settings';
import { accountForBank, findSlipEntry, lastEntryForParty, makeAccount } from '../../db/slips';
import { addTransaction, type NewTransaction } from '../../db/transactions';
import type { Category } from '../../db/types';
import { NEUTRAL } from '../palette';
import { uuid } from '../uuid';
import { arrivedRightAfter, isKBankSlip, isMakeSlip, isOwnMakeTransfer, sameSurnameInitial, slipKey, slipWarnings, surnameFits } from './check';
import { incomeCategory } from '../kplusIncome';
import { isTopUp, receiverOf, senderOf, slipDateTime } from './parse';
import type { SlipReading } from './readSlip';

/** App-local Android plugin (SlipScanPlugin.java): new photos in the gallery. */
interface SlipScanPlugin {
  checkAccess(): Promise<{ granted: boolean }>;
  requestAccess(): Promise<{ granted: boolean }>;
  listSince(opts: { since: number; limit: number }): Promise<{ items: { path: string; added: number; mimeType?: string }[] }>;
  addListener(event: 'photosChanged', cb: () => void): Promise<PluginListenerHandle>;
}
const SlipScan = registerPlugin<SlipScanPlugin>('SlipScan');

export const autoScanSupported = () => Capacitor.getPlatform() === 'android';
export const slipAccessGranted = async () => (await SlipScan.checkAccess()).granted;
export const requestPhotoAccess = async () => (await SlipScan.requestAccess()).granted;
/** Calls back when the gallery changes while the app is running (watched from the first scan on). */
export const onPhotosChanged = (cb: () => void) => SlipScan.addListener('photosChanged', cb);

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

  const read = slipDateTime(qr?.kind === 'bank' && qr.bank === '004' && qr.crcOk ? qr.ref : undefined, parsed.datetime, now);
  const when = read?.sure ? read.ms : undefined;
  const receiver = receiverOf(parsed);
  const sender = senderOf(parsed);
  const fromMake = isMakeSlip(qr, parsed);
  const accounts = await db.accounts.toArray();
  const make = fromMake ? makeAccount(accounts) : undefined;

  // MAKE slips are money going out of MAKE: an expense below, unless it went to the user's own account.
  if (parsed.amount && fromMake) {
    const at = when ?? now;
    const amount = parsed.amount.satang;
    // It arrived in K PLUS, whose "money in" notification already recorded it as income.
    const fromNotification = await db.transactions
      .where('datetime').between(at - 3 * 60_000, at + 3 * 60_000)
      .filter((t) => t.type === 'income' && t.amount === amount && !!t.slipRef?.startsWith('kplus:'))
      .first();
    // Own money: the name matches, or an earlier entry for this receiver was changed to a transfer.
    const before = receiver && make ? await lastEntryForParty('transfer', receiver.name) : undefined;
    const target = before?.paymentAccountId === make?.id ? accounts.find((a) => a.id === before?.accountId && !a.archived) : undefined;
    const own = !!target || isOwnMakeTransfer(sender?.name, receiver?.name);
    if (fromNotification) {
      // The user's own money only moved: turn that income into the transfer, unless the user edited it.
      // Same amount in K PLUS within two minutes plus a fitting surname is proof enough when the name is misread.
      const arrived = when !== undefined && arrivedRightAfter(at, fromNotification.datetime) && surnameFits(sender?.name, receiver?.name);
      const to = fromNotification.paymentAccountId ?? accountForBank(accounts, '004')?.id;
      if (!(own || arrived) || !make || !to || to === make.id || fromNotification.updatedAt !== fromNotification.createdAt) return 'skipped';
      const { categoryId: _income, ...rest } = fromNotification;
      await db.transactions.put({
        ...rest, type: 'transfer', paymentAccountId: make.id, accountId: to, slipRef: key,
        ...(receiver && { slipParty: receiver.name }), updatedAt: Date.now(),
      });
      return 'saved';
    }
    if (own) {
      const bank = target ?? accountForBank(accounts, '004');
      const shared = { amount, datetime: at, note: '', slipRef: key, ...(receiver && { slipParty: receiver.name }) };
      if (make && bank && bank.id !== make.id) {
        const typed = await db.transactions
          .where('datetime').between(at - 15 * 60_000, at + 15 * 60_000)
          .filter((t) => t.type === 'transfer' && t.amount === amount && !t.slipRef)
          .first();
        if (typed) {
          await db.transactions.update(typed.id, { slipRef: key });
          return 'skipped';
        }
        await addTransaction({ ...shared, type: 'transfer', paymentAccountId: make.id, accountId: bank.id });
      } else {
        // No Make account to take it from: it can only be recorded as money coming in.
        const category = await incomeCategory();
        await addTransaction({ ...shared, type: 'income', categoryId: category.id, paymentAccountId: bank?.id ?? category.defaultAccountId });
      }
      return 'saved';
    }
  }

  // The names fit the user sending money to themselves; proven only once the money shows up on the other side.
  const maybeOwn = surnameFits(sender?.name, receiver?.name) || isOwnMakeTransfer(sender?.name, receiver?.name);
  // K PLUS → the user's own MAKE: MAKE's "money in" notification already recorded it as income.
  const ownMake = fromMake ? undefined : makeAccount(accounts);
  const kplus = accountForBank(accounts, '004');
  if (parsed.amount && maybeOwn && when !== undefined && ownMake && kplus && kplus.id !== ownMake.id) {
    const amount = parsed.amount.satang;
    const income = await db.transactions
      .where('datetime').between(when - 3 * 60_000, when + 3 * 60_000)
      .filter((t) => t.type === 'income' && t.amount === amount && !!t.slipRef?.startsWith('make:') && t.updatedAt === t.createdAt
        && arrivedRightAfter(when, t.datetime) && sameSurnameInitial(t.slipParty, receiver?.name))
      .first();
    if (income) {
      const { categoryId: _income, ...rest } = income;
      await db.transactions.put({
        ...rest, type: 'transfer', paymentAccountId: kplus.id, accountId: ownMake.id, slipRef: key,
        ...(receiver && { slipParty: receiver.name }), updatedAt: Date.now(),
      });
      return 'saved';
    }
  }

  // Expense if the receiver was paid before; income if the sender paid us before.
  const lastExpense = receiver ? await lastEntryForParty('expense', receiver.name) : undefined;
  const lastIncome = !lastExpense && !fromMake && sender ? await lastEntryForParty('income', sender.name) : undefined;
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
    const party = (type === 'income' ? sender : receiver) ?? receiver ?? (fromMake ? undefined : sender);
    const cashId = (await db.settings.get('cashAccountId'))?.value as string | undefined;
    const bank = type === 'expense' ? qr?.bank : receiver?.bank;
    const tx: NewTransaction = {
      type,
      amount: parsed.amount.satang,
      categoryId: target.id,
      paymentAccountId: make?.id || (known && last?.paymentAccountId) || target.defaultAccountId || accountForBank(accounts, bank)?.id || cashId,
      datetime: when ?? now,
      note: (known && last?.note) || party?.name || '',
      slipRef: key,
      ...(party && { slipParty: party.name }),
      ...(type === 'expense' && maybeOwn && when !== undefined && { maybeOwn }),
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
/** Slips already filed while an older photo is still being retried, so they aren't read again on every scan. */
const filed = new Set<string>();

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
    let holding = false;
    for (const item of items) {
      if (filed.has(item.path)) {
        if (!holding) since = Math.max(since, item.added);
        continue;
      }
      let read = false;
      try {
        const blob = await (await fetch(Capacitor.convertFileSrc(item.path))).blob();
        const reading = await readSlipIfQr(blob);
        if (reading) {
          const outcome = await importSlip(reading);
          if (outcome !== 'skipped') result[outcome] += 1;
          read = true;
          filed.add(item.path);
        }
      } catch {
        // An unreadable photo is skipped; the scan goes on.
      }
      // A brand-new photo may still have been half-written: only mark it checked once it's 2 minutes
      // old (or was read fine), so the next scan retries it. Slips behind it are still read now
      // (a saved payment QR must not hold up the slip of that payment); only the mark stays put.
      if (!read && Date.now() - item.added < 120_000) holding = true;
      if (holding) continue;
      since = Math.max(since, item.added);
      await setSetting('slipScanSince', since);
    }
    if (!holding) await setSetting('slipScanSince', since);
    return result;
  } finally {
    running = false;
  }
}
