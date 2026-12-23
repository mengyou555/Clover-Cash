import type { Account, Satang, Transaction } from '../db/types';

/** How the entry reads to the rider: incoming is +, spending/decrease is −, a transfer is unsigned. */
export function signedAmount(t: Pick<Transaction, 'type' | 'amount' | 'direction'>): Satang {
  switch (t.type) {
    case 'income':
    case 'transfer':
      return t.amount;
    case 'expense':
    case 'debt_payment':
      return -t.amount;
    default:
      return t.direction === 'decrease' ? -t.amount : t.amount;
  }
}

export interface DaySummary {
  income: Satang;
  /** Counted expenses plus debt-payment interest; excludes categories hidden from Stats. */
  expense: Satang;
  /** income − expense and interest. Transfers and balance-only entries never count toward profit. */
  net: Satang;
}

/**
 * Hidden expenses (`notExpense`, e.g. credit top-ups) are left out of the shown expense total but
 * still count toward profit. Debt-payment principal is excluded; interest counts as expense.
 */
export function summarize(txs: readonly Pick<Transaction, 'type' | 'amount' | 'notExpense' | 'interestAmount'>[]): DaySummary {
  let income = 0;
  let expense = 0;
  let hidden = 0;
  for (const t of txs) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') {
      if (t.notExpense) hidden += t.amount;
      else expense += t.amount;
    } else if (t.type === 'debt_payment') expense += t.interestAmount ?? 0;
  }
  return { income, expense, net: income - expense - hidden };
}

type BalanceTx = Pick<Transaction, 'type' | 'amount' | 'direction' | 'accountId' | 'paymentAccountId' | 'principalAmount'>;

/**
 * How the payment method moves its account: expenses and debt payments spend the total amount;
 * income raises an asset or pays a liability down.
 */
export function paymentEffect(t: Pick<Transaction, 'type' | 'amount'>, kind: Account['kind']): Satang {
  if (t.type === 'asset' || t.type === 'liability') return 0;
  const intoAccount = t.type === 'income' ? t.amount : -t.amount;
  return kind === 'asset' ? intoAccount : -intoAccount;
}

/**
 * How one transaction moves its linked account's balance.
 * Balance-only entries move it by direction. A debt payment reduces a liability by principal only.
 * Linked expense/income follow the money:
 *   asset:     expense = money put in (+), income = money taken out (−)
 *   liability: expense = debt paid down (−), income = money borrowed (+)
 * A transfer's To account receives the money, like a linked expense.
 */
export function accountEffect(t: BalanceTx, kind: Account['kind']): Satang {
  if (t.type === 'asset' || t.type === 'liability') return t.direction === 'decrease' ? -t.amount : t.amount;
  if (t.type === 'debt_payment') return kind === 'liability' ? -(t.principalAmount ?? t.amount) : 0;
  const intoAccount = t.type === 'expense' || t.type === 'transfer' ? t.amount : -t.amount;
  return kind === 'asset' ? intoAccount : -intoAccount;
}

/**
 * Balance = opening balance + every linked transaction's effect. It is never stored, so editing or
 * deleting an entry corrects the balance automatically.
 */
export function accountBalance(account: Pick<Account, 'id' | 'kind' | 'openingBalance'>, txs: BalanceTx[]): Satang {
  return txs.reduce((sum, t) => {
    let next = sum;
    if (t.accountId === account.id) next += accountEffect(t, account.kind);
    if (t.paymentAccountId === account.id) next += paymentEffect(t, account.kind);
    return next;
  }, account.openingBalance);
}

/** Everything one entry does to one account (as link target and/or payment method). */
export function effectOn(t: BalanceTx, account: Pick<Account, 'id' | 'kind'>): Satang {
  let e = 0;
  if (t.accountId === account.id) e += accountEffect(t, account.kind);
  if (t.paymentAccountId === account.id) e += paymentEffect(t, account.kind);
  return e;
}

/** Totals for the Home dashboard. Liabilities are reported as the positive amount owed. */
export function balanceSummary(
  accounts: Pick<Account, 'id' | 'kind' | 'openingBalance' | 'archived'>[],
  txs: BalanceTx[],
  cashAccountId: string,
): { assets: Satang; liabilities: Satang; cash: Satang | undefined } {
  let assets = 0;
  let liabilities = 0;
  let cash: Satang | undefined;
  for (const a of accounts) {
    if (a.archived) continue;
    const b = accountBalance(a, txs);
    if (a.kind === 'asset') assets += b;
    else liabilities += b;
    if (a.id === cashAccountId) cash = b;
  }
  return { assets, liabilities, cash };
}

export interface DayGroup<T> {
  dayStart: number;
  items: T[];
  summary: DaySummary;
}

/** Groups transactions (already sorted newest first) into local days, each with its totals. */
export function groupByDay<T extends Pick<Transaction, 'type' | 'amount' | 'datetime'>>(txs: T[]): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const t of txs) {
    const dayStart = new Date(t.datetime).setHours(0, 0, 0, 0);
    let g = groups[groups.length - 1];
    if (!g || g.dayStart !== dayStart) {
      g = { dayStart, items: [], summary: { income: 0, expense: 0, net: 0 } };
      groups.push(g);
    }
    g.items.push(t);
  }
  for (const g of groups) g.summary = summarize(g.items);
  return groups;
}

/** Scale used when no goal is set: ฿500, or 125% of the current |net| if bigger. */
const NO_GOAL_MIN = 50_000;

/**
 * Position on the bipolar gauge in [-1, 1]: 0 is break-even (top centre), −1 the left end (a loss as
 * big as the goal), +1 the right end (goal reached). Without a goal the scale adapts to the day.
 */
export function gaugePosition(net: Satang, goal: Satang): { value: number; scale: Satang } {
  const scale = goal > 0
    ? Math.max(50_000, Math.ceil((goal * 1.5) / 50_000) * 50_000)
    : Math.max(NO_GOAL_MIN, Math.ceil((Math.abs(net) * 1.25) / 10_000) * 10_000);
  return { value: Math.max(-1, Math.min(1, net / scale)), scale };
}

export interface MonthlyGoalStatus {
  /** 0..1 */
  progress: number;
  /** Still to earn (0 once reached). */
  remaining: Satang;
  /** Days left in the month, today included. */
  daysLeft: number;
  /** Net needed per remaining day, rounded UP to whole baht (0 once reached). */
  perDay: Satang;
  reached: boolean;
}

/** Monthly goal progress plus the daily pace needed for the rest of the month. */
export function monthlyGoalStatus(net: Satang, goal: Satang, now = Date.now()): MonthlyGoalStatus {
  const d = new Date(now);
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const daysLeft = daysInMonth - d.getDate() + 1;
  const remaining = Math.max(0, goal - net);
  const reached = goal > 0 && remaining === 0;
  return {
    progress: goalProgress(net, goal),
    remaining,
    daysLeft,
    perDay: remaining > 0 ? Math.ceil(remaining / daysLeft / 100) * 100 : 0,
    reached,
  };
}

/** Goal progress in [0, 1]. A loss counts as 0; no goal set returns 0. */
export function goalProgress(net: Satang, goal: Satang): number {
  if (goal <= 0) return 0;
  return Math.min(1, Math.max(0, net / goal));
}
