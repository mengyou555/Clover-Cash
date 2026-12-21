import Dexie, { type EntityTable } from 'dexie';
import { CATEGORY_PALETTE, NEUTRAL } from '../lib/palette';
import { uuid } from '../lib/uuid';
import {
  ADJUSTMENT_CATEGORY_ID, BANK_NAME, buildAdjustmentCategory, buildBankAccount, buildCashAccount, buildSeed, CASH_NAME,
  V5_INCOME,
} from './seed';
import { monthlyGoalId, type Account, type Category, type MonthlyGoal, type RecurringRule, type SettingRow, type SlipInboxItem, type Tag, type TimedGoal, type Transaction, type TrashItem } from './types';

const [blue, orange, aqua, yellow, magenta, green, violet, red] = CATEGORY_PALETTE;
const V1_SEED_RECOLOR: Record<Category['kind'], Record<string, string>> = {
  expense: {
    '#ff922b': blue, '#ffd43b': orange, '#a9744f': aqua, '#868e96': yellow, '#845ef7': magenta,
    '#20c997': green, '#339af0': violet, '#ff6b6b': red, '#4dabf7': NEUTRAL,
  },
  income: { '#22d37f': aqua, '#51cf66': orange, '#94d82d': blue, '#adb5bd': NEUTRAL },
};

export class Me2DB extends Dexie {
  categories!: EntityTable<Category, 'id'>;
  tags!: EntityTable<Tag, 'id'>;
  accounts!: EntityTable<Account, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  recurring!: EntityTable<RecurringRule, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;
  monthlyGoals!: EntityTable<MonthlyGoal, 'id'>;
  timedGoals!: EntityTable<TimedGoal, 'id'>;
  slipInbox!: EntityTable<SlipInboxItem, 'id'>;
  trash!: EntityTable<TrashItem, 'id'>;

  constructor(name = 'me2') {
    super(name);
    // Only indexed fields are listed. Booleans can't be IndexedDB keys, so
    // `archived` / `active` are filtered in memory (these tables are tiny).
    this.version(1).stores({
      categories: 'id, kind, order',
      accounts: 'id, kind, order',
      transactions: 'id, datetime, [type+datetime], categoryId, accountId, recurringId',
      recurring: 'id',
      settings: 'key',
    });

    // v2: no bicycle icon anywhere. Income uses the hand-receiving-money icon; the loan uses a motorbike.
    this.version(2)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('categories').toCollection().modify((c: Category) => {
          if (c.icon === 'bike') c.icon = c.kind === 'income' ? 'hand-coins' : 'motorbike';
        });
        await tx.table('accounts').toCollection().modify((a: Account) => {
          if (a.icon === 'bike') a.icon = 'motorbike';
        });
      });

    // v3: re-colour the untouched v1 seed categories with the colour-blind-safe palette
    // (the old greens/blues were indistinguishable in the Stats donut). Only exact old values change.
    this.version(3)
      .stores({})
      .upgrade(async (tx) => {
        await tx.table('categories').toCollection().modify((c: Category) => {
          const next = V1_SEED_RECOLOR[c.kind][c.color];
          if (next) c.color = next;
          if (c.kind === 'income' && c.name === 'ทิป' && c.icon === 'hand-coins') c.icon = 'coins';
        });
      });

    // v4: payment method. Index paymentAccountId for balance queries, and give existing installs a
    // "เงินสด" (Cash) asset as the default payment method (fresh installs get it from the seed).
    this.version(4)
      .stores({ transactions: 'id, datetime, [type+datetime], categoryId, accountId, paymentAccountId, recurringId' })
      .upgrade(async (tx) => {
        const accounts: Account[] = await tx.table('accounts').toArray();
        let cash = accounts.find((a) => a.kind === 'asset' && a.name === CASH_NAME && !a.archived);
        if (!cash) {
          cash = buildCashAccount(0);
          // Put Cash first in the asset list.
          await tx.table('accounts').where('kind').equals('asset').modify((a: Account) => {
            a.order += 1;
          });
          await tx.table('accounts').add(cash);
        }
        await tx.table('settings').put({ key: 'cashAccountId', value: cash.id });
      });

    // v5: a Bank Account asset (to receive income into) and Salary / Investment income categories.
    // Only adds what's missing by name, so riders who already made their own get no duplicates.
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        const accounts: Account[] = await tx.table('accounts').toArray();
        if (!accounts.some((a) => a.kind === 'asset' && a.name === BANK_NAME)) {
          const lastAsset = Math.max(-1, ...accounts.filter((a) => a.kind === 'asset').map((a) => a.order));
          await tx.table('accounts').add(buildBankAccount(lastAsset + 1));
        }

        const income: Category[] = await tx.table('categories').where('kind').equals('income').toArray();
        let order = Math.max(-1, ...income.map((c) => c.order));
        for (const c of V5_INCOME) {
          if (income.some((x) => x.name === c.name)) continue;
          await tx.table('categories').add({ ...c, id: uuid(), kind: 'income', order: ++order, archived: false });
        }
        // Keep the catch-all "อื่นๆ" last.
        const other = income.find((c) => c.name === 'อื่นๆ');
        if (other) await tx.table('categories').update(other.id, { order: ++order });
      });

    // v6: the hidden system category for automatic balance adjustments.
    this.version(6)
      .stores({})
      .upgrade(async (tx) => {
        if (!(await tx.table('categories').get(ADJUSTMENT_CATEGORY_ID))) {
          await tx.table('categories').add(buildAdjustmentCategory());
        }
      });

    // v7: entries recorded from a bank slip carry the slip's key; index it to spot the same slip twice.
    this.version(7).stores({
      transactions: 'id, datetime, [type+datetime], categoryId, accountId, paymentAccountId, recurringId, slipRef',
    });

    // v8: slips found by the gallery auto-import that wait for the user.
    this.version(8).stores({ slipInbox: 'id, &key, addedAt' });

    // v9: deleted entries wait in the trash so they can be restored from Settings.
    this.version(9).stores({ trash: 'id, deletedAt' });

    // v10: user-managed tags are stored separately and indexed on transactions for tag filtering.
    this.version(10).stores({
      tags: 'id, &name, order',
      transactions: 'id, datetime, [type+datetime], categoryId, accountId, paymentAccountId, recurringId, slipRef, *tagIds',
    });

    // v11: monthly goals are stored per calendar month so edits don't rewrite past targets.
    this.version(11)
      .stores({ monthlyGoals: 'id, year, month' })
      .upgrade(async (tx) => {
        const legacyGoal = await tx.table('settings').get('monthlyGoal') as { value?: unknown } | undefined;
        if (typeof legacyGoal?.value === 'number' && Number.isInteger(legacyGoal.value) && legacyGoal.value > 0) {
          const now = new Date();
          const year = now.getFullYear();
          const month = now.getMonth() + 1;
          await tx.table('monthlyGoals').put({ id: monthlyGoalId(year, month), year, month, targetAmount: legacyGoal.value });
        }
        await tx.table('settings').delete('monthlyGoal');
      });

    // v12: weekly and custom date-range profit goals.
    this.version(12).stores({
      timedGoals: 'id, kind, startDate, endDate',
    });

    this.on('populate', (tx) => {
      const seed = buildSeed();
      tx.table('accounts').bulkAdd(seed.accounts);
      tx.table('categories').bulkAdd(seed.categories);
      tx.table('settings').bulkAdd(seed.settings);
    });
  }
}

export const db = new Me2DB();

/** Ask the browser not to evict our data under storage pressure (PWA). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  return (await navigator.storage.persisted()) || navigator.storage.persist();
}
