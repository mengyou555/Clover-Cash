import { Capacitor } from '@capacitor/core';
import { backupFileName, createBackup, serializeBackup } from '../db/backup';
import { db } from '../db/db';
import { setSetting } from '../db/settings';
import { startOfDay } from './datetime';

/** The folder the daily backups go into: its own folder, apart from everything else. */
export const BACKUP_FOLDER = 'Clover Cash Backup';
/** Only the newest files are kept. */
export const KEEP_BACKUPS = 7;
/** Remind to back up when nothing was backed up for this long. */
export const REMIND_AFTER = 14 * 86_400_000;

/** Bridge from electron/preload.cjs (Windows app only). */
interface DesktopBridge {
  saveBackup(name: string, text: string, keep: number): Promise<string>;
}
const desktop = () => (globalThis as { me2Desktop?: DesktopBridge }).me2Desktop;

export const autoBackupSupported = () => Capacitor.getPlatform() === 'android' || !!desktop();

/** Where the files land, for the Settings hint. */
export const backupFolderLabel = () => (desktop() ? `Documents\${BACKUP_FOLDER}` : `Documents/${BACKUP_FOLDER}`);

/** The backup files to delete so only the newest `keep` stay (names sort by date). */
export function filesToPrune(names: string[], keep = KEEP_BACKUPS): string[] {
  return names.filter((n) => /^me2-backup-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().slice(0, -keep || undefined);
}

async function writeAndroid(name: string, text: string) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  await Filesystem.writeFile({ path: `${BACKUP_FOLDER}/${name}`, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
  try {
    const { files } = await Filesystem.readdir({ path: BACKUP_FOLDER, directory: Directory.Documents });
    for (const old of filesToPrune(files.map((f) => f.name))) {
      await Filesystem.deleteFile({ path: `${BACKUP_FOLDER}/${old}`, directory: Directory.Documents }).catch(() => undefined);
    }
  } catch {
    // Pruning is best effort; the new file is already saved.
  }
}

/** One backup a day, on start or on returning to the app. Returns true when a file was written. */
export async function runAutoBackup(now = Date.now()): Promise<boolean> {
  if (!autoBackupSupported()) return false;
  const get = async <T,>(key: string) => (await db.settings.get(key as never))?.value as T | undefined;
  if ((await get<boolean>('autoBackup')) === false) return false;
  if ((await get<number>('lastAutoBackup') ?? 0) >= startOfDay(now)) return false;
  if ((await db.transactions.count()) === 0) return false;
  const name = backupFileName(now);
  const text = serializeBackup(await createBackup(now));
  const bridge = desktop();
  if (bridge) await bridge.saveBackup(name, text, KEEP_BACKUPS);
  else await writeAndroid(name, text);
  await setSetting('lastAutoBackup', now);
  await setSetting('lastBackupAt', now);
  return true;
}

/** True when the "time to back up" reminder is due (nothing backed up for 14 days, not reminded lately). */
export function backupReminderDue(now: number, lastBackupAt: number, remindedAt: number, hasData: boolean): boolean {
  return hasData && now - lastBackupAt >= REMIND_AFTER && now - remindedAt >= REMIND_AFTER;
}
