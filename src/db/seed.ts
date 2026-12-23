import { CATEGORY_PALETTE, NEUTRAL } from '../lib/palette';
import { uuid } from '../lib/uuid';
import type { Account, Category, SettingRow, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  userName: '',
  namePrompted: false,
  dailyGoal: 0,
  theme: 'dark',
  accent: '#22d37f',
  palette: 'classic',
  language: 'th',
  cashAccountId: '',
  driveLastBackup: 0,
  reminderEnabled: false,
  reminderTime: '21:00',
  soundName: '',
  soundChannelId: '',
  slipAutoScan: false,
  slipScanSince: 0,
  monthlyBudget: 0,
  autoBackup: true,
  lastBackupAt: 0,
  lastAutoBackup: 0,
  kplusNotif: false,
  kplusUnknown: [],
  makeNotif: false,
  makeNotifSince: 0,
  makeUnknown: [],
  scbNotif: false,
  scbNotifSince: 0,
  scbUnknown: [],
  backupRemindedAt: 0,
  hiddenBalanceAccountIds: [],
  favorites: [],
};

export const CASH_NAME = 'เงินสด';
export const BANK_NAME = 'บัญชีธนาคาร';

export function buildBankAccount(order = 1): Account {
  return {
    id: uuid(), name: BANK_NAME, icon: 'landmark', color: '#9fc4e6',
    kind: 'asset', openingBalance: 0, order, archived: false,
  };
}

/** Fixed id so the app can always find it (v6). */
export const ADJUSTMENT_CATEGORY_ID = 'system-balance-adjustment';

export function buildAdjustmentCategory(): Category {
  return {
    id: ADJUSTMENT_CATEGORY_ID, name: 'แก้ไขจำนวนเงิน', icon: 'calculator', color: NEUTRAL,
    // `kind` is required by the type but irrelevant: adjustment entries are balance-only (asset/liability).
    kind: 'expense', order: 9999, archived: false, system: true,
  };
}

/** Income categories added in v5 (salary, investment returns), placed before "อื่นๆ". */
export const V5_INCOME: { name: string; icon: string; color: string }[] = [
  { name: 'เงินเดือน', icon: 'briefcase', color: CATEGORY_PALETTE[3] },
  { name: 'การลงทุน', icon: 'investment', color: CATEGORY_PALETTE[4] },
];

/** The default payment method: physical cash. Exported for the v4 migration. */
export function buildCashAccount(order = 0): Account {
  return {
    id: uuid(), name: CASH_NAME, icon: 'banknote', color: '#86d9a9',
    kind: 'asset', openingBalance: 0, order, archived: false,
  };
}

/** Starter data for a rider, created once on first launch. */
export function buildSeed() {
  const cash = buildCashAccount(0);
  const motoLoan: Account = {
    id: uuid(), name: 'ผ่อนรถมอเตอร์ไซค์', icon: 'motorbike', color: '#ff6b6b',
    kind: 'liability', openingBalance: 0, order: 0, archived: false,
  };
  const bank = buildBankAccount(1);
  const savings: Account = {
    id: uuid(), name: 'เงินออม', icon: 'piggy-bank', color: '#4dabf7',
    kind: 'asset', openingBalance: 0, order: 2, archived: false,
  };

  const cat = (
    kind: Category['kind'], name: string, icon: string, color: string,
    order: number, defaultAccountId?: string,
  ): Category => ({ id: uuid(), kind, name, icon, color, order, archived: false, defaultAccountId });

  const [blue, orange, aqua, yellow, magenta, green, violet, red] = CATEGORY_PALETTE;
  const categories: Category[] = [
    cat('expense', 'น้ำมัน', 'fuel', blue, 0),
    cat('expense', 'อาหาร', 'utensils', orange, 1),
    cat('expense', 'เครื่องดื่ม', 'coffee', aqua, 2),
    cat('expense', 'ซ่อมรถ', 'wrench', yellow, 3),
    cat('expense', 'เติมเงินมือถือ', 'smartphone', magenta, 4),
    cat('expense', 'ค่าห้อง', 'home', green, 5),
    cat('expense', 'ที่จอดรถ', 'parking', violet, 6),
    cat('expense', 'ผ่อนรถ', 'motorbike', red, 7, motoLoan.id),
    cat('expense', 'ออมเงิน', 'piggy-bank', NEUTRAL, 8, savings.id),
    // Income: the first three slots stay distinct in every pairing; the v5 additions rely on the
    // labelled list in Stats as secondary encoding.
    cat('income', 'ค่ารอบ', 'hand-coins', aqua, 0),
    cat('income', 'ทิป', 'coins', orange, 1),
    cat('income', 'โบนัส', 'gift', blue, 2),
    ...V5_INCOME.map((c, i) => cat('income', c.name, c.icon, c.color, 3 + i)),
    cat('income', 'อื่นๆ', 'plus', NEUTRAL, 3 + V5_INCOME.length),
    buildAdjustmentCategory(),
  ];

  const initial: Settings = { ...DEFAULT_SETTINGS, cashAccountId: cash.id };
  const settings = (Object.keys(initial) as (keyof Settings)[]).map(
    (key) => ({ key, value: initial[key] }) as SettingRow,
  );

  return { accounts: [cash, bank, motoLoan, savings], categories, settings };
}
