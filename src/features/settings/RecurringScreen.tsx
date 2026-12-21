import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Pause, Play, Repeat, Trash2 } from 'lucide-react';
import { ItemAvatar } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { db } from '../../db/db';
import { useLookups } from '../../db/queries';
import { choiceFromRule, deleteRule, setRuleActive } from '../../db/recurring';
import type { RecurringRule } from '../../db/types';
import { useT } from '../../i18n';
import { formatShortDate } from '../../lib/datetime';
import { signedAmount } from '../../lib/ledger';
import { formatBaht } from '../../lib/money';
import { categoryLabel } from '../../lib/categories';
import { nextOccurrence } from '../../lib/recurrence';
import { repeatLabel } from '../entry/RepeatSheet';

interface RecurringScreenProps {
  onBack: () => void;
  onToast: (text: string) => void;
  /** Opens the rule in the entry editor. */
  onEdit: (rule: RecurringRule) => void;
}

/** Every recurring rule: what it records, how often, when next. Tap to edit; pause/resume or delete. */
export function RecurringScreen({ onBack, onToast, onEdit }: RecurringScreenProps) {
  const t = useT();
  const rules = useLiveQuery(() => db.recurring.toArray(), []);
  const lookups = useLookups();
  const [confirmId, setConfirmId] = useState<string>();

  // A delete confirmation expires so a stray second tap later can't delete.
  useEffect(() => {
    if (!confirmId) return;
    const id = setTimeout(() => setConfirmId(undefined), 3000);
    return () => clearTimeout(id);
  }, [confirmId]);

  const remove = async (rule: RecurringRule) => {
    if (confirmId !== rule.id) return setConfirmId(rule.id);
    await deleteRule(rule.id);
    setConfirmId(undefined);
    onToast(t('ruleDeleted'));
  };

  const now = Date.now();

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={t('recurring')} onBack={onBack} />

      {rules?.length === 0 && (
        <div className="flex flex-col items-center gap-2 px-6 py-16 text-center text-muted">
          <Repeat size={40} strokeWidth={1.5} />
          {t('noRules')}
        </div>
      )}

      <ul className="mt-4 space-y-3">
        {rules?.map((rule) => {
          const { template } = rule;
          const item = template.type === 'debt_payment'
            ? template.accountId ? lookups.accounts.get(template.accountId) : undefined
            : (template.categoryId && lookups.categories.get(template.categoryId)) ||
              (template.accountId && lookups.accounts.get(template.accountId)) || undefined;
          const category = template.type !== 'debt_payment' && template.categoryId ? lookups.categories.get(template.categoryId) : undefined;
          const itemName = category
            ? categoryLabel(category, lookups.categories, t.display)
            : t.display(item?.name);
          const payment = template.paymentAccountId ? lookups.accounts.get(template.paymentAccountId) : undefined;
          const next = rule.active ? nextOccurrence(rule, now) : undefined;
          const amount = signedAmount(template);
          const isTransfer = template.type === 'transfer';
          return (
            <li key={rule.id} className={`rounded-2xl bg-surface p-4 ${rule.active ? '' : 'opacity-60'}`}>
              <button type="button" onClick={() => onEdit(rule)} aria-label={t('editRule')} className="flex w-full items-center gap-3 text-left">
                <ItemAvatar icon={item?.icon ?? 'receipt'} color={item?.color} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">
                    {template.note || (isTransfer ? `${t.display(payment?.name)} → ${t.display(item?.name)}`
                      : template.type === 'debt_payment' ? `${t('debtPayment')} · ${itemName}` : itemName)}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {[
                      repeatLabel(choiceFromRule(rule), t),
                      payment && t.display(payment.name),
                      template.type === 'debt_payment' && t('principalAmountDisplay', { amount: formatBaht(template.principalAmount ?? template.amount) }),
                      template.type === 'debt_payment' && template.interestAmount
                        ? t('interestAmountDisplay', { amount: formatBaht(template.interestAmount) }) : undefined,
                    ].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <span className={`font-bold tabular-nums ${isTransfer ? 'text-asset' : amount < 0 ? 'text-expense' : 'text-income'}`}>
                  {formatBaht(amount, { signed: !isTransfer })}
                </span>
              </button>

              <div className="mt-3 flex items-center gap-2">
                <span className="flex-1 text-sm font-semibold text-muted">
                  {rule.active ? (next ? t('nextOn', { date: formatShortDate(next, t.locale) }) : '') : t('paused')}
                </span>
                <button
                  type="button"
                  onClick={() => setRuleActive(rule.id, !rule.active)}
                  aria-label={rule.active ? t('pause') : t('resume')}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-2 text-muted active:scale-90"
                >
                  {rule.active ? <Pause size={16} /> : <Play size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => remove(rule)}
                  aria-label={t('deleteRule')}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold transition ${confirmId === rule.id ? 'bg-expense text-white' : 'w-9 bg-surface-2 px-0 text-expense'}`}
                >
                  <Trash2 size={16} />
                  {confirmId === rule.id && t('tapAgainDelete')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
