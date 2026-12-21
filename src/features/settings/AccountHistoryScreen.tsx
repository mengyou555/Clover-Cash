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
import { formatDayHeader } from '../../lib/datetime';
import { FIT_HERO, fitText } from '../../lib/fit';
import { effectOn } from '../../lib/ledger';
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
 * method, with the amount it moved THIS account by (paying with a card shows +debt on the card).
 */
export function AccountHistoryScreen({ account, onBack, onEditAccount, onEditTransaction }: AccountHistoryScreenProps) {
  const t = useT();
  const { hiddenBalanceAccountIds } = useSettings();
  const todayStart = useDayStart();
  const balance = useAccountBalance(account.id) ?? account.openingBalance;
  const balanceHidden = account.kind === 'asset' && hiddenBalanceAccountIds.includes(account.id);
  const lookups = useLookups();
  const txs = useLiveQuery(async () => (await transactionsForAccount(account.id)).sort((a, b) => b.datetime - a.datetime), [account.id]);

  const days = useMemo(() => {
    const out: { day: number; items: { tx: Transaction; effect: number }[]; net: number }[] = [];
    for (const tx of txs ?? []) {
      const day = new Date(tx.datetime).setHours(0, 0, 0, 0);
      const effect = effectOn(tx, account);
      let g = out.at(-1);
      if (!g || g.day !== day) out.push((g = { day, items: [], net: 0 }));
      g.items.push({ tx, effect });
      g.net += effect;
    }
    return out;
  }, [txs, account]);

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

      {days.map((g) => (
        <section key={g.day} className="mt-5">
          <div className="flex items-baseline justify-between px-1 pb-2">
            <h2 className="font-semibold">{formatDayHeader(g.day, todayStart, t.locale, { today: t('today'), yesterday: t('yesterday') })}</h2>
            <span className={`font-bold tabular-nums ${g.net < 0 ? 'text-expense' : g.net > 0 ? 'text-income' : 'text-muted'}`}>
              {formatBaht(g.net, { signed: true })}
            </span>
          </div>
          <div className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {g.items.map(({ tx, effect }) => (
              <button
                key={tx.id}
                type="button"
                onClick={() => onEditTransaction(tx)}
                aria-label={t('editEntry')}
                className="block w-full px-4 text-left transition active:bg-surface-2"
              >
                <TransactionRow tx={tx} {...lookups} amount={effect} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
