import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

/*
 * Local notifications (Capacitor LocalNotifications) with an optional custom sound.
 * The daily reminder and custom sounds are Android features; on the web/desktop builds the
 * functions report "unsupported" so the UI can say so instead of failing silently.
 */

export const DEFAULT_CHANNEL = 'me2-default';
const REMINDER_ID = 1001;
const TEST_ID = 1002;

interface NotificationSoundPlugin {
  install(opts: { data: string; fileName: string; mimeType: string; channelName: string }): Promise<{ channelId: string; uri: string }>;
  reset(): Promise<void>;
}
const NotificationSound = registerPlugin<NotificationSoundPlugin>('NotificationSound');

export const notificationsSupported = () => Capacitor.isNativePlatform();
export const customSoundSupported = () => Capacitor.getPlatform() === 'android';

// Imported directly, never returned from a Promise: Capacitor plugin objects answer EVERY property
// (including .then) as a native method, so resolving a Promise with one throws
// "LocalNotifications.then() is not implemented" and every call silently fails.
const ln = LocalNotifications;

/** Asks for permission if needed (Android 13+ shows the system prompt). */
export async function ensurePermission(): Promise<boolean> {
  let status = (await ln.checkPermissions()).display;
  if (status === 'prompt' || status === 'prompt-with-rationale') status = (await ln.requestPermissions()).display;
  return status === 'granted';
}

/** Me2's default channel (system default sound). Safe to call repeatedly. */
export async function ensureDefaultChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  await ln.createChannel({ id: DEFAULT_CHANNEL, name: 'Clover Cash', importance: 4, vibration: true });
}

/** "HH:mm" → { hour, minute }, clamped; anything unparseable falls back to 21:00. */
export const parseTime = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return { hour: 21, minute: 0 };
  return { hour: Math.min(23, Number(m[1])), minute: Math.min(59, Number(m[2])) };
};

export interface ReminderText {
  title: string;
  body: string;
}

/** (Re)schedules the repeating daily reminder, or cancels it when disabled. */
export async function syncDailyReminder(enabled: boolean, time: string, channelId: string, text: ReminderText): Promise<void> {
  if (!notificationsSupported()) return;
  await ln.cancel({ notifications: [{ id: REMINDER_ID }] });
  if (!enabled) return;
  await ensureDefaultChannel();
  await ln.schedule({
    notifications: [{
      id: REMINDER_ID,
      title: text.title,
      body: text.body,
      channelId: channelId || DEFAULT_CHANNEL,
      schedule: { on: parseTime(time), allowWhileIdle: true },
      // A "log your day" nudge doesn't need minute precision. Exact alarms (the default) make
      // Android 12+ open the "Alarms & reminders" settings screen mid-flow, and Google Play
      // restricts that permission to alarm/calendar apps.
      isExactNotification: false,
    }],
  });
}

/** Posts a notification right away (to hear the chosen sound). No alarm involved. */
export async function sendTestNotification(channelId: string, text: ReminderText): Promise<void> {
  await ensureDefaultChannel();
  await ln.schedule({
    // isExactNotification must be false even with no schedule: the plugin checks every notification
    // in the call and would otherwise open the "Alarms & reminders" settings screen.
    notifications: [{ id: TEST_ID, title: text.title, body: text.body, channelId: channelId || DEFAULT_CHANNEL, isExactNotification: false }],
  });
}

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Max size for a notification sound; anything larger isn't a notification sound. */
export const MAX_SOUND_BYTES = 5 * 1024 * 1024;

/** Installs a picked audio file as the notification sound. Returns the new channel id. */
export async function installCustomSound(file: File, channelName: string): Promise<string> {
  if (!customSoundSupported()) throw new Error('unsupported');
  if (!file.type.startsWith('audio/') || file.size > MAX_SOUND_BYTES) throw new Error('invalid-audio');
  const { channelId } = await NotificationSound.install({
    data: await fileToBase64(file),
    fileName: file.name,
    mimeType: file.type,
    channelName,
  });
  return channelId;
}

export async function resetCustomSound(): Promise<void> {
  if (customSoundSupported()) await NotificationSound.reset();
}
