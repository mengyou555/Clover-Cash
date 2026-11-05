import { useEffect, useState } from 'react';
import { AlertTriangle, History } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { backupCounts, restoreBackup, type BackupFile } from '../../db/backup';
import { useT } from '../../i18n';
import { formatShortDate, formatTime } from '../../lib/datetime';

interface RestoreSheetProps {
  backup?: BackupFile;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** Shows what a backup contains, then replaces all data after a two-tap confirmation. */
export function RestoreSheet({ backup, onClose, onDone }: RestoreSheetProps) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => setConfirming(false), [backup]);
  // The confirmation expires so a stray second tap later can't wipe data.
  useEffect(() => {
    if (!confirming) return;
    const id = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(id);
  }, [confirming]);

  const counts = backup && backupCounts(backup);

  const restore = async () => {
    if (!backup) return;
    if (!confirming) return setConfirming(true);
    setBusy(true);
    try {
      await restoreBackup(backup);
      onDone(t('restored', { n: backup.data.transactions.length }));
    } catch {
      onDone(t('backupFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={!!backup} onClose={onClose} title={t('restoreTitle')}>
      {backup && counts && (
        <div className="space-y-4 px-2">
          <div className="flex items-center gap-3 rounded-xl bg-surface-2 p-4">
            <History size={22} className="shrink-0 text-accent" />
            <div className="min-w-0">
              <div className="font-semibold">
                {t('backupFrom', { date: `${formatShortDate(backup.exportedAt, t.locale)} ${formatTime(backup.exportedAt)}` })}
              </div>
              <div className="text-sm text-muted">
                {t('nEntries', { n: counts.transactions })} · {t('recurring')} {counts.recurring}
              </div>
            </div>
          </div>
          <p className="flex items-start gap-2 text-sm font-semibold text-liability">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" /> {t('restoreWarn')}
          </p>
          <button
            type="button"
            onClick={restore}
            disabled={busy}
            className={`w-full rounded-xl py-3.5 font-bold transition active:scale-[0.98] disabled:opacity-40 ${confirming ? 'bg-expense text-white' : 'bg-accent text-on-accent'}`}
          >
            {busy ? t('working') : confirming ? t('tapAgainConfirm') : t('restoreBtn')}
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
