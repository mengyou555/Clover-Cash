import { describe, expect, it } from 'vitest';
import { backupReminderDue, filesToPrune, REMIND_AFTER } from './autoBackup';

describe('filesToPrune', () => {
  it('keeps the newest 7 backups and ignores other files', () => {
    const names = Array.from({ length: 9 }, (_, i) => `me2-backup-2026-10-0${i + 1}.json`).concat('notes.txt');
    expect(filesToPrune(names)).toEqual(['me2-backup-2026-10-01.json', 'me2-backup-2026-10-02.json']);
  });
  it('deletes nothing with 7 or fewer', () => {
    expect(filesToPrune(['me2-backup-2026-10-01.json'])).toEqual([]);
  });
});

describe('backupReminderDue', () => {
  const now = 100 * 86_400_000;
  it('reminds after 14 days without a backup, then waits another 14', () => {
    expect(backupReminderDue(now, now - REMIND_AFTER, 0, true)).toBe(true);
    expect(backupReminderDue(now, now - REMIND_AFTER, now - 86_400_000, true)).toBe(false);
    expect(backupReminderDue(now, now - 86_400_000, 0, true)).toBe(false);
    expect(backupReminderDue(now, 0, 0, false)).toBe(false);
  });
});
