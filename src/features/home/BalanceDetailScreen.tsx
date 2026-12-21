import { useEffect, useState } from 'react';
import { AccountRows } from '../../components/AccountRows';
import { PageHeader } from '../../components/PageHeader';
import { useAccountsWithBalances } from '../../db/queries';
import type { AccountKind, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { pushBack } from '../../lib/backStack';
import { FIT_HERO, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';
import { AccountHistoryScreen } from '../settings/AccountHistoryScreen';

interface BalanceDetailScreenProps {
  kind: AccountKind;
  onBack: () => void;
  onToast: (message: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}

/** Breakdown behind Home's "Total assets" / "Total liabilities": every item, its amount and share. Tap one for its history. */
export function BalanceDetailScreen({ kind, onBack, onToast, onEditTransaction }: BalanceDetailScreenProps) {
  const t = useT();
  const all = useAccountsWithBalances();
  const items = (all ?? []).filter((x) => x.account.kind === kind).sort((a, b) => b.balance - a.balance);
  const total = items.reduce((s, x) => s + x.balance, 0);
  const color = kind === 'asset' ? 'text-asset' : 'text-liability';
  const totalText = formatBaht(total);
  const [historyId, setHistoryId] = useState<string>();
  useEffect(() => (historyId ? pushBack(() => setHistoryId(undefined)) : undefined), [historyId]);
  // Both views share the app's scroll area, so each starts from the top.
  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
  }, [historyId]);

  const historyAccount = items.find((x) => x.account.id === historyId)?.account;
  if (historyAccount) {
    return <AccountHistoryScreen account={historyAccount} onBack={() => setHistoryId(undefined)} onEditTransaction={onEditTransaction} />;
  }

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={kind === 'asset' ? t('totalAssets') : t('totalLiabilities')} onBack={onBack} />

      <section className="mt-4 rounded-3xl bg-surface p-5">
        <div className="text-sm font-semibold text-muted">{t('total')}</div>
        <div className={`font-bold tracking-tight tabular-nums ${color} ${fitText(totalText, FIT_HERO, 'text-2xl')}`}>
          {totalText}
        </div>
      </section>

      <div className="mt-4">
        <AccountRows items={items} onOpen={setHistoryId} onToast={onToast} shares />
      </div>
    </div>
  );
}
