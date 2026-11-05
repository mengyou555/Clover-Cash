import { useState } from 'react';
import { CloudDownload, CloudUpload } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { BackupError, createBackup, parseBackup, serializeBackup, type BackupFile } from '../../db/backup';
import { setSetting, useSettings } from '../../db/settings';
import { useT, type MessageKey } from '../../i18n';
import { formatShortDate, formatTime } from '../../lib/datetime';
import { downloadBackup, driveClientId, driveSupported, getDriveToken, uploadBackup } from '../../lib/drive';

interface DriveSheetProps {
  open: boolean;
  onClose: () => void;
  onToast: (message: string) => void;
  /** A downloaded, validated backup, handed to the restore confirmation. */
  onRestoreCandidate: (backup: BackupFile) => void;
}

export const RESTORE_ERRORS: Record<string, MessageKey> = {
  invalid: 'restoreInvalid',
  notMe2: 'restoreNotMe2',
  newer: 'restoreNewer',
};

/** Back up to / restore from the rider's Google Drive (private app folder). */
export function DriveSheet({ open, onClose, onToast, onRestoreCandidate }: DriveSheetProps) {
  const t = useT();
  const { driveLastBackup } = useSettings();
  const [busy, setBusy] = useState<'up' | 'down'>();
  const supported = driveSupported();

  const backUp = async () => {
    setBusy('up');
    try {
      const token = await getDriveToken();
      await uploadBackup(token, serializeBackup(await createBackup()));
      await setSetting('driveLastBackup', Date.now());
      await setSetting('lastBackupAt', Date.now());
      onToast(t('driveSaved'));
    } catch {
      onToast(t('driveFailed'));
    } finally {
      setBusy(undefined);
    }
  };

  const restore = async () => {
    setBusy('down');
    try {
      const token = await getDriveToken();
      const text = await downloadBackup(token);
      if (!text) return onToast(t('driveEmpty'));
      onClose();
      onRestoreCandidate(parseBackup(text));
    } catch (e) {
      onToast(e instanceof BackupError ? t(RESTORE_ERRORS[e.code]) : t('driveFailed'));
    } finally {
      setBusy(undefined);
    }
  };

  const status = !driveClientId()
    ? t('driveNotConfigured')
    : !supported
      ? t('driveWebOnly')
      : driveLastBackup
        ? t('driveLast', { date: `${formatShortDate(driveLastBackup, t.locale)} ${formatTime(driveLastBackup)}` })
        : t('driveNever');

  const action = (key: 'up' | 'down', label: string, I: typeof CloudUpload, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      disabled={!supported || !!busy}
      className={`flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-bold transition active:scale-[0.98] disabled:opacity-40 ${key === 'up' ? 'bg-accent text-on-accent' : 'bg-surface-2'}`}
    >
      <I size={20} /> {busy === key ? t('working') : label}
    </button>
  );

  return (
    <BottomSheet open={open} onClose={onClose} title={t('googleDrive')}>
      <div className="space-y-3 px-2">
        <p className="rounded-xl bg-surface-2 px-4 py-3 text-sm font-semibold text-muted">{status}</p>
        {action('up', t('driveBackupNow'), CloudUpload, backUp)}
        {action('down', t('driveRestore'), CloudDownload, restore)}
      </div>
    </BottomSheet>
  );
}
