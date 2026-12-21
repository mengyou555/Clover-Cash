import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ensurePermission } from './notifications';

interface RecurringBackgroundPlugin {
  setEnabled(options: { enabled: boolean }): Promise<void>;
}

const RecurringBackground = registerPlugin<RecurringBackgroundPlugin>('RecurringBackground');
let permissionWarningShown = false;
let permissionPromptAttempted = false;

export async function syncRecurringBackground(enabled: boolean): Promise<boolean> {
  if (Capacitor.getPlatform() !== 'android') return true;
  if (enabled) {
    const granted = permissionPromptAttempted
      ? (await LocalNotifications.checkPermissions()).display === 'granted'
      : await ensurePermission();
    permissionPromptAttempted = true;
    if (!granted) {
      if (!permissionWarningShown) {
        console.error('Recurring background checks need notification permission for their ongoing status notification.');
        permissionWarningShown = true;
      }
      return false;
    }
  } else {
    permissionPromptAttempted = false;
  }
  permissionWarningShown = false;
  await RecurringBackground.setEnabled({ enabled });
  return true;
}
