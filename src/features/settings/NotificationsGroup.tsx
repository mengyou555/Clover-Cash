import { useRef, useState } from 'react';
import { BellRing, Clock, Music } from 'lucide-react';
import { setSetting, useSettings } from '../../db/settings';
import { useT } from '../../i18n';
import {
  customSoundSupported, ensurePermission, installCustomSound, notificationsSupported, resetCustomSound,
  sendTestNotification,
} from '../../lib/notifications';

/** Settings → การแจ้งเตือน: daily reminder, its time, custom sound, and a test button. */
export function NotificationsGroup({ onToast }: { onToast: (text: string) => void }) {
  const t = useT();
  const { reminderEnabled, reminderTime, soundName, soundChannelId } = useSettings();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const supported = notificationsSupported();
  const text = { title: t('reminderTitle'), body: t('testBody') };

  const toggleReminder = async () => {
    if (!reminderEnabled && !(await ensurePermission())) return onToast(t('notifDenied'));
    // App's useReminderSync reschedules whenever these settings change.
    await setSetting('reminderEnabled', !reminderEnabled);
  };

  const onSoundPicked = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      if (!(await ensurePermission())) return onToast(t('notifDenied'));
      const channelId = await installCustomSound(file, t('reminderTitle'));
      await setSetting('soundChannelId', channelId);
      await setSetting('soundName', file.name);
      onToast(t('soundSet', { name: file.name }));
    } catch {
      onToast(t('soundFailed'));
    } finally {
      setBusy(false);
    }
  };

  const useDefaultSound = async () => {
    await resetCustomSound();
    await setSetting('soundChannelId', '');
    await setSetting('soundName', '');
  };

  const test = async () => {
    if (!(await ensurePermission())) return onToast(t('notifDenied'));
    await sendTestNotification(soundChannelId, text);
  };

  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{t('notifications')}</h2>
      <div className={`divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface ${supported ? '' : 'opacity-50'}`}>
        {/* Daily reminder switch */}
        <button
          type="button"
          role="switch"
          aria-checked={reminderEnabled}
          disabled={!supported}
          onClick={toggleReminder}
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2"
        >
          <BellRing size={20} strokeWidth={1.75} className="text-muted" />
          <span className="flex-1 font-semibold">{t('dailyReminder')}</span>
          <span className={`relative h-7 w-12 rounded-full transition ${reminderEnabled ? 'bg-accent' : 'bg-surface-3'}`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${reminderEnabled ? 'left-6' : 'left-1'}`} />
          </span>
        </button>

        {reminderEnabled && (
          <label className="flex items-center gap-3 px-4 py-3.5">
            <Clock size={20} strokeWidth={1.75} className="text-muted" />
            <span className="flex-1 font-semibold">{t('reminderTime')}</span>
            <input
              type="time"
              value={reminderTime}
              onChange={(e) => e.target.value && setSetting('reminderTime', e.target.value)}
              aria-label={t('reminderTime')}
              className="rounded-lg bg-surface-2 px-3 py-1.5 font-semibold tabular-nums outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
        )}

        {/* Sound: default, or a file picked from the phone */}
        <div className="flex items-center gap-3 px-4 py-3.5">
          <Music size={20} strokeWidth={1.75} className="text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{t('notificationSound')}</span>
            <span className="block truncate text-sm text-muted">
              {customSoundSupported() ? soundName || t('defaultSound') : t('customSoundAndroidOnly')}
            </span>
          </span>
          {customSoundSupported() && (
            <span className="flex shrink-0 gap-2">
              {soundName && (
                <button type="button" onClick={useDefaultSound} className="rounded-full bg-surface-2 px-3 py-1.5 text-sm font-semibold text-muted active:scale-95">
                  {t('resetSound')}
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
                className="rounded-full bg-accent px-3 py-1.5 text-sm font-bold text-on-accent active:scale-95 disabled:opacity-40"
              >
                {busy ? t('working') : t('pickSound')}
              </button>
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={!supported}
          onClick={test}
          className="flex w-full items-center justify-center px-4 py-3.5 font-semibold text-accent active:bg-surface-2"
        >
          {t('testNotification')}
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => {
          onSoundPicked(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </section>
  );
}
