/** All money values are integers in satang (฿1 = 100 satang). */
export type Satang = number;

export type CategoryKind = 'income' | 'expense';
export type AccountKind = 'asset' | 'liability';
/** Transfers only move balances; debt payments reduce a liability and expense only their interest. */
export type TransactionType = 'income' | 'expense' | 'asset' | 'liability' | 'transfer' | 'debt_payment';

export interface Category {
  id: string;
  name: string;
  /** Optional one-level parent category; the parent remains selectable on its own. */
  parentId?: string;
  /** Icon key, resolved by the icon registry in the UI. */
  icon: string;
  color: string;
  kind: CategoryKind;
  /** Auto-link: entries in this category also move this account's balance. */
  defaultAccountId?: string;
  /** Entries in this category are hidden from the Stats breakdown (e.g. credit top-ups); they still count toward profit. */
  notExpense?: boolean;
  /** Expense categories: the most to spend here each calendar month, subcategories included. */
  monthlyLimit?: Satang;
  order: number;
  archived: boolean;
  /**
   * Built-in category the app uses itself (e.g. balance adjustments). Never shown in the entry
   * pickers or Settings, but displayed normally in History.
   */
  system?: boolean;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  order: number;
}

export interface Account {
  id: string;
  name: string;
  icon: string;
  color: string;
  kind: AccountKind;
  openingBalance: Satang;
  order: number;
  archived: boolean;
}

export interface MonthlyGoal {
  /** `${year}-${month padded to 2 digits}`, with month 1–12. */
  id: string;
  year: number;
  month: number;
  targetAmount: Satang;
  /** Set when the user reset the goal: only entries from this moment on count. */
  resetAt?: number;
}

export type TimedGoalKind = 'weekly' | 'custom';

export interface TimedGoal {
  id: string;
  kind: TimedGoalKind;
  targetAmount: Satang;
  /** Local midnight; weekly goals use Monday of the selected week. */
  startDate: number;
  /** End of the goal period; custom goals store local midnight of the end date, inclusive in queries. */
  endDate: number;
  /** Weekly goals only: set when the user reset the goal, so only entries from this moment on count. */
  resetAt?: number;
}

export function monthlyGoalId(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Always positive; the effect is derived from `type` and `direction`. */
  amount: Satang;
  /** Portion of an income total that is a tip, shown separately in category statistics. */
  tipAmount?: Satang;
  /** Required for debt_payment; principal + interest must equal amount. */
  principalAmount?: Satang;
  interestAmount?: Satang;
  /** Tags assigned by the user. */
  tagIds?: string[];
  /** Required for income/expense. */
  categoryId?: string;
  /**
   * Where the money GOES. Optional link on income/expense (e.g. a loan payment pays the loan down,
   * a savings deposit grows savings); required for asset/liability entries and as a transfer's To.
   */
  accountId?: string;
  /**
   * Payment method / funding source on income/expense: the asset or liability the money came FROM
   * (expense: Cash goes down, a credit card's debt goes up) or went INTO (income). A transfer's From.
   */
  paymentAccountId?: string;
  /** Only for asset/liability entries (balance-only, no effect on profit). */
  direction?: 'increase' | 'decrease';
  /** Epoch milliseconds. */
  datetime: number;
  note: string;
  recurringId?: string;
  /**
   * Recorded from a bank slip: its QR bank + reference ("004:0152…"), or "ocr:<printed ref>" when the
   * QR couldn't be read. Lets the slip reader warn when the same slip is recorded twice.
   */
  slipRef?: string;
  /**
   * Hidden from the Stats breakdown (e.g. a credit top-up). It still counts in expense totals and
   * profit, and still moves account balances. (Field name kept for stored data.)
   */
  notExpense?: boolean;
  /** Recorded from a bank slip: the other side's name (who was paid / who paid), to guess the category next time. */
  slipParty?: string;
  /**
   * Set on an expense from a slip whose receiver may be the user: if the same amount then arrives in
   * the user's other bank app, the entry becomes a transfer.
   */
  maybeOwn?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

export type Frequency =
  | 'daily' | 'monthly' | 'yearly' | 'every2months' | 'every3months' | 'every6months'
  /** Only on `weekdays`. */
  | 'weekly';

export interface RecurringRule {
  id: string;
  template: Pick<Transaction, 'type' | 'amount' | 'categoryId' | 'accountId' | 'paymentAccountId' | 'direction' | 'principalAmount' | 'interestAmount' | 'note' | 'tagIds'>;
  frequency: Frequency;
  /** Used when frequency is 'weekly'. */
  weekdays: Weekday[];
  /** Epoch ms of the first occurrence; later ones keep its time of day (and day of month). */
  startDate: number;
  /** Entries have been generated up to and including this moment. */
  lastRunDate: number;
  active: boolean;
}

/** The parts of an entry that a favourite fills in. */
export type FavoriteTemplate = RecurringRule['template'];

/** An entry the user pinned to fill in again, note included. */
export interface Favorite extends FavoriteTemplate {
  id: string;
}

export interface Settings {
  userName: string;
  /** The first-run "what's your name?" sheet was shown (saved or dismissed), so don't ask again. */
  namePrompted: boolean;
  dailyGoal: Satang;
  theme: 'light' | 'dark' | 'system';
  accent: string;
  /** Theme set key (see PALETTES); 'classic' uses `accent`. */
  palette: string;
  language: 'th' | 'en';
  /** The asset shown as "Cash Balance" on Home and pre-selected as the payment method. */
  cashAccountId: string;
  /** Epoch ms of the last successful Google Drive backup (0 = never). */
  driveLastBackup: number;
  /** Daily "log your day" local notification. */
  reminderEnabled: boolean;
  /** "HH:mm" */
  reminderTime: string;
  /** Display name of the custom notification sound ('' = default sound). */
  soundName: string;
  /** Android channel carrying the custom sound ('' = Me2's default channel). */
  soundChannelId: string;
  /** Read new slip photos from the gallery automatically (Android). */
  slipAutoScan: boolean;
  /** Photos added after this moment (epoch ms) haven't been checked yet. */
  slipScanSince: number;
  /** Monthly spending budget (0 = off): drives "safe to spend" on Home. */
  monthlyBudget: Satang;
  /** Save a backup file once a day into the "Clover Cash Backup" folder (Android / Windows app). */
  autoBackup: boolean;
  /** Epoch ms of the last backup of any kind (file, auto, Drive); 0 = never. */
  lastBackupAt: number;
  /** Epoch ms of the last automatic daily backup. */
  lastAutoBackup: number;
  /** Record K PLUS "money in" notifications as income (Android, needs notification access). */
  kplusNotif: boolean;
  /** K PLUS notification titles that weren't recognised (for learning new wording). */
  kplusUnknown: string[];
  /** The same for MAKE by KBank. */
  makeNotif: boolean;
  /** MAKE notifications posted before this moment (epoch ms) are not imported. */
  makeNotifSince: number;
  /** "title · text" of MAKE notifications that weren't recognised, shown in Settings. */
  makeUnknown: string[];
  /** The same three for SCB EASY. */
  scbNotif: boolean;
  scbNotifSince: number;
  scbUnknown: string[];
  /** Epoch ms the "time to back up" reminder was last shown. */
  backupRemindedAt: number;
  /** Account IDs whose individual balances are hidden in the UI. */
  hiddenBalanceAccountIds: string[];
  /** Pinned entries, newest first. */
  favorites: Favorite[];
}

/** A slip found by the gallery auto-import that needs the user (new party, or a doubtful read). */
export interface SlipInboxItem {
  id: string;
  /** slipRef of the slip, to never import it twice. */
  key: string;
  /** The slip reader's output (plain data, incl. a small preview). */
  reading: unknown;
  addedAt: number;
}

/** A deleted entry, kept so it can be restored from Settings (purged after TRASH_DAYS). */
export interface TrashItem {
  id: string;
  tx: Transaction;
  deletedAt: number;
}

export type SettingKey = keyof Settings;

export interface SettingRow<K extends SettingKey = SettingKey> {
  key: K;
  value: Settings[K];
}
