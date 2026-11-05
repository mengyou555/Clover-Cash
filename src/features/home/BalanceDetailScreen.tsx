import { ItemAvatar } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { useAccountsWithBalances } from '../../db/queries';
import type { AccountKind } from '../../db/types';
import { useT } from '../../i18n';
import { FIT_HERO, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';

interface BalanceDetailScreenProps {
  kind: AccountKind;
  onBack: () => void;
}

/** Breakdown behind Home's "Total assets" / "Total liabilities": every item, its amount and share. */
export function BalanceDetailScreen({ kind, onBack }: BalanceDetailScreenProps) {
  const t = useT();
  const all = useAccountsWithBalances();
  const items = (all ?? []).filter((x) => x.account.kind === kind).sort((a, b) => b.balance - a.balance);
  const total = items.reduce((s, x) => s + x.balance, 0);
  const color = kind === 'asset' ? 'text-asset' : 'text-liability';
  // Shares are only meaningful against a positive total of positive balances.
  const shareBase = items.reduce((s, x) => s + Math.max(0, x.balance), 0);

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={kind === 'asset' ? t('totalAssets') : t('totalLiabilities')} onBack={onBack} />

      <section className="mt-4 rounded-3xl bg-surface p-5">
        <div className="text-sm font-semibold text-muted">{t('total')}</div>
        <div className={`font-bold tracking-tight tabular-nums ${color} ${fitText(formatBaht(total), FIT_HERO, 'text-2xl')}`}>
          {formatBaht(total)}
        </div>
      </section>

      <ul className="mt-4 divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
        {items.map(({ account, balance }) => {
          const share = shareBase > 0 ? Math.max(0, balance) / shareBase : 0;
          return (
            <li key={account.id} className="px-4 py-3">
              <div className="flex items-center gap-3">
                <ItemAvatar icon={account.icon} color={account.color} />
                <span className="min-w-0 flex-1 truncate font-semibold">{t.display(account.name)}</span>
                <span className="text-sm font-semibold text-muted tabular-nums">{Math.round(share * 100)}%</span>
                <span className={`font-bold tabular-nums ${balance < 0 ? 'text-expense' : 'text-text'}`}>{formatBaht(balance)}</span>
              </div>
              <span className="mt-2 ml-13 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${share * 100}%`, backgroundColor: account.color }} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
