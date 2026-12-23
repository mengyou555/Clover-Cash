import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pencil, ReceiptText } from 'lucide-react';
import { ItemAvatar } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { TransactionRow } from '../../components/TransactionRow';
import { useAccountBalance, useDayStart, useLookups } from '../../db/queries';
import { useSettings } from '../../db/settings';
import { transactionsForAccount } from '../../db/transactions';
import type { Account, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { monthLabel } from '../../i18n/labels';
import { accountMonths } from '../../lib/accountTrend';
import { formatDayHeader } from '../../lib/datetime';
import { FIT_HERO, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';

interface AccountHistoryScreenProps {
  account: Account;
  onBack: () => void;
  /** Shows the pencil that opens the account editor. */
  onEditAccount?: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

/**
 * One asset's (or liability's) own history: every entry that moved it, as link target or as payment
 * method, with the amount it moved THIS account by (paying with a card shows +debt on the card) and
 * the balance it left. Each month starts with what went in and out.
 */
export function AccountHistoryScreen({ account, onBack, onEditAccount, onEditTransaction }: AccountHistoryScreenProps) {
  const t = useT();
  const { hiddenBalanceAccountIds } = useSettings();
  const todayStart = useDayStart();
  const balance = useAccountBalance(account.id) ?? account.openingBalance;
  const balanceHidden = account.kind === 'asset' && hiddenBalanceAccountIds.includes(account.id);
  const lookups = useLookups();
  const txs = useLiveQuery(() => transactionsForAccount(account.id), [account.id]);

  const months = useMemo(() => accountMonths(account, txs ?? []), [txs, account]);
  const [upLabel, downLabel] = account.kind === 'asset' ? [t('moneyIn'), t('moneyOut')] : [t('increase'), t('decrease')];

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader
        title={t.display(account.name)}
        onBack={onBack}
        action={onEditAccount && (
          <button type="button" onClick={onEditAccount} aria-label={t('editAccount')} className="rounded-full p-2 text-muted active:bg-surface-2">
            <Pencil size={20} />
          </button>
        )}
      />

      <section className="mt-4 flex items-center gap-4 rounded-3xl bg-surface p-5">
        <ItemAvatar icon={account.icon} color={account.color} size={48} />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-muted">{t('currentBalance')}</div>
          <div className={`font-bold tracking-tight tabular-nums ${balance < 0 ? 'text-expense' : 'text-text'} ${fitText(balanceHidden ? t('hiddenBalance') : formatBaht(balance), FIT_HERO, 'text-2xl')}`}>
            {balanceHidden ? t('hiddenBalance') : formatBaht(balance)}
          </div>
        </div>
      </section>

      {txs?.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-16 text-muted">
          <ReceiptText size={40} strokeWidth={1.5} />
          {t('noAccountEntries')}
        </div>
      )}

      {months.map((m) => (
        <div key={m.month}>
          <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-4 border-b border-surface-3 px-1 pb-2 text-sm">
            <h2 className="text-base font-bold">{monthLabel(t, m.month)}</h2>
            <span className="flex gap-4 tabular-nums">
              <span><span className="text-muted">{upLabel}</span> <span className="font-semibold text-income">{formatBaht(m.up)}</span></span>
              <span><span className="text-muted">{downLabel}</span> <span className="font-semibold text-expense">{formatBaht(m.down)}</span></span>
            </span>
          </div>
          {m.days.map((g) => (
            <section key={g.day} className="mt-4">
              <div className="flex items-baseline justify-between px-1 pb-2">
                <h3 className="font-semibold">{formatDayHeader(g.day, todayStart, t.locale, { today: t('today'), yesterday: t('yesterday') })}</h3>
                <span className={`font-bold tabular-nums ${g.net < 0 ? 'text-expense' : g.net > 0 ? 'text-income' : 'text-muted'}`}>
                  {formatBaht(g.net, { signed: true })}
                </span>
              </div>
              <div className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
                {g.items.map(({ tx, effect, after }) => (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    aria-label={t('editEntry')}
                    className="block w-full px-4 text-left transition active:bg-surface-2"
                  >
                    <TransactionRow tx={tx} {...lookups} amount={effect} balanceAfter={balanceHidden ? undefined : after} />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}
