import { db } from './db';
import { buildCashAccount, CASH_NAME } from './seed';
import { monthlyGoalId, type Account, type Category, type MonthlyGoal, type RecurringRule, type SettingRow, type Tag, type TimedGoal, type Transaction } from './types';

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
    monthlyGoals: MonthlyGoal[];
    timedGoals?: TimedGoal[];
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
  return db.transaction('r', [db.categories, db.tags, db.accounts, db.transactions, db.recurring, db.settings, db.monthlyGoals, db.timedGoals], async () => ({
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
      monthlyGoals: await db.monthlyGoals.toArray(),
      timedGoals: await db.timedGoals.toArray(),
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
  const goalsOk = d && isObj(d) && (
    allHave(d.monthlyGoals, ['id', 'year', 'month', 'targetAmount'])
    || d.monthlyGoals === undefined && schema < 11
  );
  const timedGoalsOk = d && isObj(d) && (
    d.timedGoals === undefined || allHave(d.timedGoals, ['id', 'kind', 'targetAmount', 'startDate', 'endDate'])
  );
  const accountById = new Map<string, Record<string, unknown>>();
  const categoryById = new Map<string, Record<string, unknown>>();
  if (isObj(d) && Array.isArray(d.accounts)) {
    for (const account of d.accounts) if (isObj(account) && typeof account.id === 'string') accountById.set(account.id, account);
  }
  if (isObj(d) && Array.isArray(d.categories)) {
    for (const category of d.categories) if (isObj(category) && typeof category.id === 'string') categoryById.set(category.id, category);
  }
  const debtPaymentsOk = isObj(d) && Array.isArray(d.transactions) && Array.isArray(d.accounts) && Array.isArray(d.categories)
    && (d.transactions as unknown[]).every((value) => {
      if (!isObj(value)) return false;
      if (value.type !== 'debt_payment') return true;
      const debt = accountById.get(typeof value.accountId === 'string' ? value.accountId : '');
      const source = accountById.get(typeof value.paymentAccountId === 'string' ? value.paymentAccountId : '');
      const category = categoryById.get(typeof value.categoryId === 'string' ? value.categoryId : '');
      const principal = value.principalAmount;
      const interest = value.interestAmount;
      if (typeof value.amount !== 'number' || value.amount <= 0
        || typeof principal !== 'number' || !Number.isInteger(principal) || principal < 0
        || typeof interest !== 'number' || !Number.isInteger(interest) || interest < 0) return false;
      return principal + interest === value.amount
        && debt?.kind === 'liability' && source?.kind === 'asset'
        && (interest > 0 ? category?.kind === 'expense' : !value.categoryId)
        && !value.notExpense && !value.tipAmount && !value.direction;
    });
  const ok =
    isObj(d) &&
    allHave(d.categories, ['id', 'name', 'kind']) &&
    tagsOk &&
    allHave(d.accounts, ['id', 'name', 'kind', 'openingBalance']) &&
    allHave(d.transactions, ['id', 'type', 'amount', 'datetime']) &&
    allHave(d.recurring, ['id', 'template', 'frequency', 'startDate']) &&
    allHave(d.settings, ['key', 'value']) &&
    goalsOk &&
    timedGoalsOk &&
    debtPaymentsOk &&
    (d.transactions as Transaction[]).every((t) =>
      Number.isInteger(t.amount) && typeof t.datetime === 'number'
      && (t.type !== 'debt_payment' || Number.isInteger(t.principalAmount) && Number.isInteger(t.interestAmount)
        && (t.principalAmount ?? -1) >= 0 && (t.interestAmount ?? -1) >= 0
        && t.principalAmount! + t.interestAmount! === t.amount),
    ) &&
    (Array.isArray(d.monthlyGoals) ? (d.monthlyGoals as MonthlyGoal[]).every((goal) =>
      Number.isInteger(goal.year) && Number.isInteger(goal.month) && goal.month >= 1 && goal.month <= 12
      && Number.isInteger(goal.targetAmount) && goal.targetAmount > 0
      && goal.id === monthlyGoalId(goal.year, goal.month),
    ) : true);
  if (!ok) throw new BackupError('invalid');
  const data = raw.data as BackupFile['data'];
  return { ...(raw as unknown as BackupFile), data: { ...data, tags: data.tags ?? [], monthlyGoals: data.monthlyGoals ?? [], timedGoals: data.timedGoals ?? [] } };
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
  await db.transaction('rw', [db.categories, db.tags, db.accounts, db.transactions, db.recurring, db.settings, db.monthlyGoals, db.timedGoals, db.trash], async () => {
    // The trash belongs to the data being replaced.
    await Promise.all([db.categories.clear(), db.tags.clear(), db.accounts.clear(), db.transactions.clear(), db.recurring.clear(), db.settings.clear(), db.monthlyGoals.clear(), db.timedGoals.clear(), db.trash.clear()]);
    await db.categories.bulkPut(b.data.categories);
    await db.tags.bulkPut(b.data.tags);
    await db.accounts.bulkPut(b.data.accounts);
    await db.transactions.bulkPut(b.data.transactions);
    await db.recurring.bulkPut(b.data.recurring);
    await db.monthlyGoals.bulkPut(b.data.monthlyGoals);
    await db.timedGoals.bulkPut(b.data.timedGoals ?? []);

    // Older backups held a single goal; preserve it as this month's starting target.
    const legacyGoal = b.data.settings.find((row) => String(row.key) === 'monthlyGoal')?.value;
    await db.settings.bulkPut(b.data.settings.filter((row) => String(row.key) !== 'monthlyGoal'));
    if (!b.data.monthlyGoals.length && typeof legacyGoal === 'number' && Number.isInteger(legacyGoal) && legacyGoal > 0) {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      await db.monthlyGoals.put({ id: monthlyGoalId(year, month), year, month, targetAmount: legacyGoal });
    }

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
