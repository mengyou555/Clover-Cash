import { useRef, useState } from 'react';
import { ArchiveRestore, ChevronRight, FileSpreadsheet, FolderOpen, RotateCcw, Save } from 'lucide-react';
import { BackupError, backupFileName, createBackup, parseBackup, serializeBackup, type BackupFile } from '../../db/backup';
import { setSetting, useSettings } from '../../db/settings';
import { useT } from '../../i18n';
import { autoBackupSupported, backupFolderLabel, runAutoBackup } from '../../lib/autoBackup';
import { saveFile } from '../../lib/exportFile';
import { RESTORE_ERRORS } from './DriveSheet';
import { ExportSheet } from './ExportSheet';
import { ResetSettingsSheet } from './ResetSettingsSheet';
import { RestoreSheet } from './RestoreSheet';
import { Group, Row, Switch } from './SettingsRows';

/** Settings → สำรองและส่งออก: backups, restore, export, and (kept apart at the end) deleting everything. */
export function DataSettings({ onToast }: { onToast: (text: string) => void }) {
  const t = useT();
  const settings = useSettings();
  const [restoreCandidate, setRestoreCandidate] = useState<BackupFile>();
  const [exportOpen, setExportOpen] = useState(false);
  const [resetSettingsOpen, setResetSettingsOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const backupToFile = async () => {
    try {
      const name = backupFileName();
      const blob = new Blob([serializeBackup(await createBackup())], { type: 'application/json' });
      if (await saveFile(blob, name)) {
        await setSetting('lastBackupAt', Date.now());
        onToast(t('backupSaved', { file: name }));
      }
    } catch {
      onToast(t('backupFailed'));
    }
  };

  /** Validates the picked file before anything is touched; the restore sheet then confirms. */
  const onFilePicked = async (file: File | undefined) => {
    if (!file) return;
    try {
      setRestoreCandidate(parseBackup(await file.text()));
    } catch (e) {
      onToast(t(e instanceof BackupError ? RESTORE_ERRORS[e.code] : 'restoreInvalid'));
    }
  };

  return (
    <>
      <Group>
        {autoBackupSupported() && (
          <Switch
            icon={ArchiveRestore}
            label={t('autoBackup')}
            hint={t('autoBackupHint', { folder: backupFolderLabel() })}
            on={settings.autoBackup}
            onToggle={async () => {
              const next = !settings.autoBackup;
              await setSetting('autoBackup', next);
              if (next) runAutoBackup().catch(() => onToast(t('backupFailed')));
            }}
          />
        )}
        <Row icon={Save} label={t('backupToFile')} onClick={backupToFile} />
        <Row icon={FolderOpen} label={t('restoreFromFile')} onClick={() => fileInput.current?.click()} />
      </Group>
      <Group>
        <Row icon={FileSpreadsheet} label={t('exportRow')} onClick={() => setExportOpen(true)} />
      </Group>
      <Group>
        <button
          type="button"
          onClick={() => setResetSettingsOpen(true)}
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2"
        >
          <RotateCcw size={20} strokeWidth={1.75} className="text-liability" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('resetSettings')}</span>
            <span className="block text-sm text-muted">{t('resetSettingsHint')}</span>
          </span>
          <ChevronRight size={18} className="text-muted" />
        </button>
      </Group>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          onFilePicked(e.target.files?.[0]);
          e.target.value = ''; // allow picking the same file again
        }}
      />
      <ExportSheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        onDone={(msg) => {
          setExportOpen(false);
          onToast(msg);
        }}
      />
      <RestoreSheet
        backup={restoreCandidate}
        onClose={() => setRestoreCandidate(undefined)}
        onDone={(msg) => {
          setRestoreCandidate(undefined);
          onToast(msg);
        }}
      />
      <ResetSettingsSheet
        open={resetSettingsOpen}
        onClose={() => setResetSettingsOpen(false)}
        onDone={(msg) => {
          setResetSettingsOpen(false);
          onToast(msg);
        }}
      />
    </>
  );
}
