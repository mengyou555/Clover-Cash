import { ArrowLeftRight, Repeat } from 'lucide-react';
import type { Account, Category, Satang, Tag, Transaction } from '../db/types';
import { useT } from '../i18n';
import { formatTime } from '../lib/datetime';
import { signedAmount } from '../lib/ledger';
import { formatBaht } from '../lib/money';
import { categoryLabel } from '../lib/categories';
import { ItemAvatar } from './Icon';

const AMOUNT_COLOR: Record<Transaction['type'], string> = {
  income: 'text-income',
  expense: 'text-expense',
  asset: 'text-asset',
  liability: 'text-liability',
  transfer: 'text-asset',
  debt_payment: 'text-expense',
};

interface TransactionRowProps {
  tx: Transaction;
  categories: Map<string, Category>;
  accounts: Map<string, Account>;
  tags?: Map<string, Tag>;
  /** Show this signed amount instead (e.g. the effect on one account in its history). */
  amount?: Satang;
  /** The account's balance right after this entry (account history). */
  balanceAfter?: Satang;
  /** Makes the time tappable (History: change the date/time without opening the editor). */
  onTimeTap?: () => void;
}

export function TransactionRow({ tx, categories, accounts, tags, amount, balanceAfter, onTimeTap }: TransactionRowProps) {
  const t = useT();
  const category = tx.categoryId ? categories.get(tx.categoryId) : undefined;
  const account = tx.accountId ? accounts.get(tx.accountId) : undefined;
  const payment = tx.paymentAccountId ? accounts.get(tx.paymentAccountId) : undefined;
  const isTransfer = tx.type === 'transfer';
  // Income/expense rows show their category; balance-only rows show the account; transfers "From → To".
  const main = category ?? account;
  const title = isTransfer
    ? `${t.display(payment?.name)} → ${t.display(account?.name)}`
    : category ? categoryLabel(category, categories, t.display) : t.display(main?.name);
  const linkedName = category && account ? t.display(account.name) : undefined;
  const tipDetails = tx.type === 'income' && tx.tipAmount
    ? [
        t('customerIncomeAmount', { amount: formatBaht(tx.amount - tx.tipAmount) }),
        t('tipAmountDisplay', { amount: formatBaht(tx.tipAmount) }),
      ]
    : [];
  const debtDetails = tx.type === 'debt_payment'
    ? [
        t('principalAmountDisplay', { amount: formatBaht(tx.principalAmount ?? tx.amount) }),
        tx.interestAmount ? t('interestAmountDisplay', { amount: formatBaht(tx.interestAmount) }) : undefined,
      ]
    : [];
  const details = (isTransfer
    ? [tx.note || t('transfer')]
    : tx.type === 'debt_payment'
      ? [tx.note, linkedName, payment && t.display(payment.name), ...debtDetails]
      : [...tipDetails, tx.note || linkedName, payment && t.display(payment.name)])
    .filter(Boolean)
    .join(' · ');
  const tagItems = (tx.tagIds ?? []).map((id) => tags?.get(id)).filter((tag): tag is Tag => !!tag);
  const time = formatTime(tx.datetime);

  return (
    <div className="flex items-center gap-3 py-2.5">
      {isTransfer ? (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-asset/15 text-asset">
          <ArrowLeftRight size={20} />
        </span>
      ) : (
        <ItemAvatar icon={main?.icon ?? 'receipt'} color={main?.color} />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-semibold">{title}</span>
          {tx.recurringId && <Repeat size={13} className="shrink-0 text-muted" aria-label={t('recurring')} />}
        </div>
        <div className="truncate text-xs text-muted">
          {onTimeTap ? (
            <button
              type="button"
              // Keep the row's own tap (edit) and swipe from firing.
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onTimeTap();
              }}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label={`${t('changeTime')} ${time}`}
              className="-mx-1 -my-1 rounded-md px-1 py-1 tabular-nums underline decoration-dotted underline-offset-2 active:bg-surface-2"
            >
              {time}
            </button>
          ) : (
            time
          )}
          {details && ` · ${details}`}
        </div>
        {!!tagItems.length && (
          <div className="mt-1 flex flex-wrap gap-1">
            {tagItems.map((tag) => (
              <span key={tag.id} className="rounded-full border px-2 py-0.5 text-[15px] font-semibold" style={{ backgroundColor: `${tag.color}26`, borderColor: tag.color }}>
                {tag.name}
              </span>
            ))}
          </div>
        )}
      </div>
      <span className={`text-right font-semibold tabular-nums ${amount === undefined ? AMOUNT_COLOR[tx.type] : amount < 0 ? 'text-expense' : 'text-income'}`}>
        {formatBaht(amount ?? signedAmount(tx), { signed: amount !== undefined || !isTransfer })}
        {balanceAfter !== undefined && (
          <span className="block text-xs font-normal text-muted">{t('balanceShort', { amount: formatBaht(balanceAfter) })}</span>
        )}
      </span>
    </div>
  );
}
