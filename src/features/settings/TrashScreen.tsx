import { useLiveQuery } from 'dexie-react-hooks';
import { RotateCcw, Trash2 } from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { TransactionRow } from '../../components/TransactionRow';
import { db } from '../../db/db';
import { useLookups } from '../../db/queries';
import { restoreTransaction, TRASH_DAYS } from '../../db/transactions';
import { useT } from '../../i18n';
import { formatShortDate } from '../../lib/datetime';

interface TrashScreenProps {
  onBack: () => void;
  onToast: (text: string) => void;
}

/** Deleted entries from the last TRASH_DAYS days, newest first, each with a Restore button. */
export function TrashScreen({ onBack, onToast }: TrashScreenProps) {
  const t = useT();
  const lookups = useLookups();
  const items = useLiveQuery(() => db.trash.orderBy('deletedAt').reverse().toArray(), []);

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={t('trash')} onBack={onBack} />
      <p className="mt-2 px-1 text-sm text-muted">{t('trashHint', { days: TRASH_DAYS })}</p>

      {items?.length === 0 && (
        <div className="flex flex-col items-center gap-2 py-16 text-muted">
          <Trash2 size={40} strokeWidth={1.5} />
          {t('trashEmpty')}
        </div>
      )}

      {!!items?.length && (
        <div className="mt-4 divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
          {items.map((item) => (
            <div key={item.id} className="flex items-center gap-2 pr-2 pl-4">
              <div className="min-w-0 flex-1">
                <TransactionRow tx={item.tx} {...lookups} />
                <div className="-mt-2 pb-2 text-xs text-muted">
                  {t('deletedOn', { date: formatShortDate(item.deletedAt, t.locale) })} · {formatShortDate(item.tx.datetime, t.locale)}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await restoreTransaction(item.tx);
                  onToast(t('trashRestored'));
                }}
                aria-label={t('restore')}
                className="flex shrink-0 items-center gap-1 rounded-full bg-surface-2 px-3 py-2 text-sm font-semibold text-accent active:bg-surface-3"
              >
                <RotateCcw size={16} /> {t('restore')}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
