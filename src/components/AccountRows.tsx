import { ChevronRight, Eye, EyeOff } from 'lucide-react';
import { setAccountBalanceHidden, useSettings } from '../db/settings';
import type { Account, Satang } from '../db/types';
import { useT } from '../i18n';
import { formatBaht } from '../lib/money';
import { ItemAvatar } from './Icon';

interface AccountRowsProps {
  items: { account: Account; balance: Satang }[];
  onOpen: (accountId: string) => void;
  onToast: (message: string) => void;
  /** Adds each account's share of the total, as a percentage and a bar. */
  shares?: boolean;
}

/** Accounts with their balances. Tap a row for its history; the eye hides that balance (assets only). */
export function AccountRows({ items, onOpen, onToast, shares }: AccountRowsProps) {
  const t = useT();
  const { hiddenBalanceAccountIds } = useSettings();
  // Shares are only meaningful against a positive total of positive balances.
  const shareBase = items.reduce((s, x) => s + Math.max(0, x.balance), 0);

  return (
    <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
      {items.map(({ account, balance }) => {
        const share = shareBase > 0 ? Math.max(0, balance) / shareBase : 0;
        const balanceHidden = hiddenBalanceAccountIds.includes(account.id);
        return (
          <li key={account.id} className="relative px-4 py-3">
            {/* Covers the whole row; the eye button sits above it. */}
            <button
              type="button"
              onClick={() => onOpen(account.id)}
              aria-label={t('accountHistory', { name: t.display(account.name) })}
              className="absolute inset-0 transition active:bg-text/5"
            />
            <div className="flex items-center gap-3">
              <ItemAvatar icon={account.icon} color={account.color} />
              <span className="flex min-w-0 flex-1 items-center gap-0.5 font-semibold">
                <span className="truncate">{t.display(account.name)}</span>
                <ChevronRight size={16} aria-hidden className="shrink-0 text-muted" />
              </span>
              {shares && <span className="text-sm font-semibold text-muted tabular-nums">{Math.round(share * 100)}%</span>}
              <span className={`font-bold tabular-nums ${balance < 0 && !balanceHidden ? 'text-expense' : 'text-text'}`}>
                {balanceHidden ? t('hiddenBalance') : formatBaht(balance)}
              </span>
              {account.kind === 'asset' && (
                <button
                  type="button"
                  onClick={() => {
                    setAccountBalanceHidden(account.id, !balanceHidden).catch((error: unknown) => {
                      console.error('Failed to update account balance visibility.', error);
                      onToast(t('balanceVisibilityFailed'));
                    });
                  }}
                  aria-label={t(balanceHidden ? 'showAccountBalance' : 'hideAccountBalance')}
                  aria-pressed={balanceHidden}
                  title={t(balanceHidden ? 'showAccountBalance' : 'hideAccountBalance')}
                  className="relative rounded-lg p-2 text-muted active:bg-surface-2"
                >
                  {balanceHidden ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              )}
            </div>
            {shares && (
              <span className="mt-2 ml-13 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${share * 100}%`, backgroundColor: account.color }} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
