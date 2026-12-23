import { useEffect, useState } from 'react';
import { AccountRows } from '../../components/AccountRows';
import { MonthChart } from '../../components/MonthChart';
import { PageHeader } from '../../components/PageHeader';
import { useAccountsWithBalances, useDayStart, useNetWorthTrend } from '../../db/queries';
import type { AccountKind, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { pushBack } from '../../lib/backStack';
import { FIT_SMALL, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';
import { AccountHistoryScreen } from '../settings/AccountHistoryScreen';
import { ManageListScreen } from '../settings/ManageListScreen';

interface AssetsScreenProps {
  onToast: (message: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}

type Page = { historyId: string } | { manage: AccountKind };

/** The Assets tab: every account and debt on one page, with what is left after debts. */
export function AssetsScreen({ onToast, onEditTransaction }: AssetsScreenProps) {
  const t = useT();
  const all = useAccountsWithBalances() ?? [];
  const trend = useNetWorthTrend(useDayStart()) ?? [];
  const [page, setPage] = useState<Page>();
  const back = () => setPage(undefined);
  useEffect(() => (page ? pushBack(() => setPage(undefined)) : undefined), [page]);
  // Every page shares the app's scroll area, so each starts from the top.
  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
  }, [page]);

  if (page && 'manage' in page) return <ManageListScreen kind={page.manage} onBack={back} onToast={onToast} onEditTransaction={onEditTransaction} />;
  const historyAccount = page && all.find((x) => x.account.id === page.historyId)?.account;
  if (historyAccount) return <AccountHistoryScreen account={historyAccount} onBack={back} onEditTransaction={onEditTransaction} />;

  const group = (kind: AccountKind) => {
    const items = all.filter((x) => x.account.kind === kind);
    return { kind, items, total: items.reduce((s, x) => s + x.balance, 0) };
  };
  const assets = group('asset');
  const liabilities = group('liability');
  const net = assets.total - liabilities.total;

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-10">
      <PageHeader title={t('tabAssets')} />

      <section className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-surface p-4 text-center">
        {[
          { label: t('asset'), text: formatBaht(assets.total), color: 'text-asset' },
          { label: t('liability'), text: formatBaht(liabilities.total), color: 'text-liability' },
          { label: t('total'), text: formatBaht(net), color: net < 0 ? 'text-expense' : 'text-text' },
        ].map((c) => (
          <div key={c.label} className="min-w-0">
            <div className="text-xs text-muted">{c.label}</div>
            <div className={`mt-0.5 truncate font-bold tabular-nums ${c.color} ${fitText(c.text, FIT_SMALL, 'text-xs')}`}>{c.text}</div>
          </div>
        ))}
      </section>

      {trend.length >= 3 && <MonthChart title={t('netWorth')} points={trend} kind="line" color="text-accent" />}

      {[assets, liabilities].map(({ kind, items, total }) => (
        <section key={kind} className="mt-5">
          <div className="mb-1 flex items-center gap-2 px-1">
            <h2 className="font-semibold">{t(kind)}</h2>
            <span className={`font-bold tabular-nums ${kind === 'asset' ? 'text-asset' : 'text-liability'}`}>{formatBaht(total)}</span>
            <button type="button" onClick={() => setPage({ manage: kind })} className="-mr-2 ml-auto min-h-11 rounded-lg px-3 text-sm font-semibold text-accent active:bg-surface-2">
              {t('manage')}
            </button>
          </div>
          {items.length > 0 && <AccountRows items={items} onOpen={(historyId) => setPage({ historyId })} onToast={onToast} />}
        </section>
      ))}
    </div>
  );
}
