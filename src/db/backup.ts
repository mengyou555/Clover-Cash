import { db } from './db';
import { buildCashAccount, CASH_NAME } from './seed';
import type { Account, Category, RecurringRule, SettingRow, Tag, Transaction } from './types';

export const BACKUP_APP = 'me2';
export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: typeof BACKUP_APP;
  format: typeof BACKUP_FORMAT;
  /** Database schema version that wrote the file. */
  schema: number;
  exportedAt: number;
  data: {
    categories: Category[];
    tags: Tag[];
    accounts: Account[];
    transactions: Transaction[];
    recurring: RecurringRule[];
    settings: SettingRow[];
  };
}

export type BackupErrorCode = 'invalid' | 'notMe2' | 'newer';

export class BackupError extends Error {
  constructor(public code: BackupErrorCode) {
    super(code);
  }
}

/** Snapshot of everything, read in one transaction so it's internally consistent. */
export async function createBackup(now = Date.now()): Promise<BackupFile> {
  return db.transaction('r', [db.categories, db.tags, db.accounts, db.transactions, db.recurring, db.settings], async () => ({
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    schema: db.verno,
    exportedAt: now,
    data: {
      categories: await db.categories.toArray(),
      tags: await db.tags.toArray(),
      accounts: await db.accounts.toArray(),
      transactions: await db.transactions.toArray(),
      recurring: await db.recurring.toArray(),
      settings: await db.settings.toArray(),
    },
  }));
}

export const serializeBackup = (b: BackupFile) => JSON.stringify(b);

/** "me2-backup-2026-10-07.json" (file names keep the real date so they sort on disk). */
export function backupFileName(now = Date.now()): string {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `me2-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const allHave = (list: unknown, keys: string[]) =>
  Array.isArray(list) && list.every((x) => isObj(x) && keys.every((k) => k in x));

/**
 * Parses and validates a backup BEFORE anything is touched. Throws BackupError:
 * 'invalid' (not JSON / damaged), 'notMe2' (some other app's file), 'newer' (made by a newer Me2).
 */
export function parseBackup(text: string, currentSchema = db.verno): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupError('invalid');
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP) throw new BackupError('notMe2');
  if (raw.format !== BACKUP_FORMAT || typeof raw.schema !== 'number') throw new BackupError('invalid');
  if (raw.schema > currentSchema) throw new BackupError('newer');
  const d = raw.data;
  const schema = raw.schema as number;
  const tagsOk = d && isObj(d) && (
    Array.isArray(d.tags) && allHave(d.tags, ['id', 'name', 'color', 'order'])
    || d.tags === undefined && schema < 10
  );
  const ok =
    isObj(d) &&
    allHave(d.categories, ['id', 'name', 'kind']) &&
    tagsOk &&
    allHave(d.accounts, ['id', 'name', 'kind', 'openingBalance']) &&
    allHave(d.transactions, ['id', 'type', 'amount', 'datetime']) &&
    allHave(d.recurring, ['id', 'template', 'frequency', 'startDate']) &&
    allHave(d.settings, ['key', 'value']) &&
    (d.transactions as Transaction[]).every((t) => Number.isInteger(t.amount) && typeof t.datetime === 'number');
  if (!ok) throw new BackupError('invalid');
  const data = raw.data as BackupFile['data'];
  return { ...(raw as unknown as BackupFile), data: { ...data, tags: data.tags ?? [] } };
}

export function backupCounts(b: BackupFile) {
  return {
    transactions: b.data.transactions.length,
    categories: b.data.categories.length,
    tags: b.data.tags.length,
    accounts: b.data.accounts.length,
    recurring: b.data.recurring.length,
  };
}

/**
 * Replaces ALL current data with the backup, atomically: if anything fails, nothing changes.
 * Backups from older versions get the defaults later versions rely on (e.g. a Cash account).
 */
export async function restoreBackup(b: BackupFile): Promise<void> {
  await db.transaction('rw', [db.categories, db.tags, db.accounts, db.transactions, db.recurring, db.settings, db.trash], async () => {
    // The trash belongs to the data being replaced.
    await Promise.all([db.categories.clear(), db.tags.clear(), db.accounts.clear(), db.transactions.clear(), db.recurring.clear(), db.settings.clear(), db.trash.clear()]);
    await db.categories.bulkPut(b.data.categories);
    await db.tags.bulkPut(b.data.tags);
    await db.accounts.bulkPut(b.data.accounts);
    await db.transactions.bulkPut(b.data.transactions);
    await db.recurring.bulkPut(b.data.recurring);
    await db.settings.bulkPut(b.data.settings);

    // Older backups predate the payment-method Cash account.
    const cashId = (await db.settings.get('cashAccountId'))?.value as string | undefined;
    if (!cashId || !(await db.accounts.get(cashId))) {
      const existing = b.data.accounts.find((a) => a.kind === 'asset' && a.name === CASH_NAME && !a.archived);
      const cash = existing ?? buildCashAccount(0);
      if (!existing) await db.accounts.add(cash);
      await db.settings.put({ key: 'cashAccountId', value: cash.id });
    }
  });
}
