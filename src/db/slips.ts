import { accountMatchesBank } from '../lib/slip/banks';
import { partyKey } from '../lib/slip/check';
import { db } from './db';
import { BANK_NAME } from './seed';
import type { Account, Transaction, TransactionType } from './types';

/** The entry already recorded from this slip, if any. */
export function findSlipEntry(slipRef: string): Promise<Transaction | undefined> {
  return db.transactions.where('slipRef').equals(slipRef).first();
}

/** The latest entry of this type with the same other party: its category is the best guess for a new slip. */
export function lastEntryForParty(type: TransactionType, name: string): Promise<Transaction | undefined> {
  const key = partyKey(name);
  if (!key) return Promise.resolve(undefined);
  return db.transactions
    .where('[type+datetime]')
    .between([type, -Infinity], [type, Infinity])
    .reverse()
    // Only the party name read from earlier slips; the note is the user's own text and never matches.
    .filter((t) => !!t.slipParty && partyKey(t.slipParty) === key)
    .first();
}

/** The payment method used last time with this category (to pre-pick it for the next entry). */
export async function lastPaymentFor(categoryId: string): Promise<string | undefined> {
  const entries = await db.transactions.where('categoryId').equals(categoryId).toArray();
  return entries.filter((t) => t.paymentAccountId).sort((a, b) => b.datetime - a.datetime)[0]?.paymentAccountId;
}

/** The asset account named after MAKE ("Make", "MAKE by KBank"), if the user has one. */
export const makeAccount = (accounts: Account[]): Account | undefined =>
  accounts.find((a) => a.kind === 'asset' && !a.archived && /(^|[^a-z])make($|[^a-z])/i.test(a.name));

/** The asset a bank transfer most likely went through: one named after that bank, else the generic bank account. */
export function accountForBank(accounts: Account[], bank: string | undefined): Account | undefined {
  const assets = accounts.filter((a) => a.kind === 'asset' && !a.archived);
  return (bank ? assets.find((a) => accountMatchesBank(a.name, bank)) : undefined) ?? assets.find((a) => a.name === BANK_NAME);
}
