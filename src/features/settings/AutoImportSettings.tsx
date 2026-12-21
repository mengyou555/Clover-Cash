import { useEffect, useState } from 'react';
import { BellRing, ChevronRight, RefreshCw, ScanText, ShieldCheck, Volume2 } from 'lucide-react';
import { setSetting, useSettings } from '../../db/settings';
import { useT } from '../../i18n';
import { kplusAccessGranted, kplusSupported, moneyInVoiceOn, openKPlusAccessSettings, runBankImport, setMoneyInVoice } from '../../lib/kplusIncome';
import { autoScanSupported, requestPhotoAccess } from '../../lib/slip/autoImport';
import { Group, Switch } from './SettingsRows';

export const autoImportSupported = () => autoScanSupported() || kplusSupported();

/** Settings → บันทึกอัตโนมัติ (Android): slips from the gallery and K PLUS / MAKE / SCB "money in" notifications. */
export function AutoImportSettings({ onToast }: { onToast: (text: string) => void }) {
  const t = useT();
  const settings = useSettings();
  const [refreshing, setRefreshing] = useState(false);
  const [voice, setVoice] = useState(false);
  useEffect(() => {
    if (kplusSupported()) moneyInVoiceOn().then(setVoice).catch((error) => console.error('Could not read the money-in voice setting.', error));
  }, []);

  const toggleVoice = async () => {
    try {
      const on = await setMoneyInVoice(!voice);
      setVoice(on);
      if (voice) return;
      if (!on) return onToast(t('moneyInVoiceMissing'));
      if (await kplusAccessGranted()) return onToast(t('moneyInVoiceSample'));
      onToast(t('kplusNeedAccess'));
      await openKPlusAccessSettings();
    } catch (error) {
      console.error('Could not change the money-in voice setting.', error);
      onToast(t('moneyInVoiceMissing'));
    }
  };

  const startImport = async () => {
    if (await kplusAccessGranted()) {
      runBankImport().catch((error) => console.error('Bank notification import failed; queued notifications will retry.', error));
    } else {
      onToast(t('kplusNeedAccess'));
      await openKPlusAccessSettings();
    }
  };

  return (
    <>
      {autoScanSupported() && (
        <Group>
          <Switch
            icon={ScanText}
            label={t('slipAutoScan')}
            hint={t('slipAutoScanHint')}
            on={settings.slipAutoScan}
            onToggle={async () => {
              if (settings.slipAutoScan) return setSetting('slipAutoScan', false);
              if (!(await requestPhotoAccess())) return onToast(t('slipNoAccess'));
              // Start from the last 24 hours, so today's slips come in too.
              await setSetting('slipScanSince', Date.now() - 86_400_000);
              await setSetting('slipAutoScan', true);
            }}
          />
        </Group>
      )}
      {kplusSupported() && (
        <Group title={t('bankNotifGroup')}>
          <Switch
            icon={BellRing}
            label={t('kplusNotif')}
            hint={t('kplusNotifHint')}
            on={settings.kplusNotif}
            onToggle={async () => {
              if (settings.kplusNotif) return setSetting('kplusNotif', false);
              await setSetting('kplusNotif', true);
              await startImport();
            }}
          />
          <Switch
            icon={BellRing}
            label={t('makeNotif')}
            hint={t('makeNotifHint')}
            on={settings.makeNotif}
            onToggle={async () => {
              if (settings.makeNotif) return setSetting('makeNotif', false);
              // Start from the last 24 hours, not everything queued since the app was installed.
              await setSetting('makeNotifSince', Date.now() - 86_400_000);
              await setSetting('makeNotif', true);
              await startImport();
            }}
          />
          <Switch
            icon={BellRing}
            label={t('scbNotif')}
            hint={t('scbNotifHint')}
            on={settings.scbNotif}
            onToggle={async () => {
              if (settings.scbNotif) return setSetting('scbNotif', false);
              await setSetting('scbNotifSince', Date.now() - 86_400_000);
              await setSetting('scbNotif', true);
              await startImport();
            }}
          />
          <Switch icon={Volume2} label={t('moneyInVoice')} hint={t('moneyInVoiceHint')} on={voice} onToggle={toggleVoice} />
          <button
            type="button"
            onClick={async () => {
              try {
                await openKPlusAccessSettings();
              } catch (error) {
                console.error('Could not open notification access settings.', error);
                onToast(t('kplusAccessSettingsFailed'));
              }
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2"
          >
            <ShieldCheck size={20} strokeWidth={1.75} className="text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t('kplusAccessSettings')}</span>
              <span className="block text-sm text-muted">{t('kplusAccessSettingsHint')}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-muted" />
          </button>
          {(settings.kplusNotif || settings.makeNotif || settings.scbNotif) && (
            <button
              type="button"
              disabled={refreshing}
              aria-busy={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  if (!(await kplusAccessGranted())) {
                    onToast(t('kplusNeedAccess'));
                    await openKPlusAccessSettings();
                    return;
                  }
                  const added = await runBankImport();
                  if (added === undefined) onToast(t('kplusRefreshBusy'));
                  else onToast(added ? t('kplusRefreshAdded', { count: added }) : t('kplusRefreshEmpty'));
                } catch (error) {
                  console.error('Manual bank notification refresh failed.', error);
                  onToast(t('kplusRefreshFailed'));
                } finally {
                  setRefreshing(false);
                }
              }}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2 disabled:opacity-60"
            >
              <RefreshCw size={20} strokeWidth={1.75} className={`text-muted ${refreshing ? 'animate-spin' : ''}`} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t('kplusRefresh')}</span>
                <span className="block text-sm text-muted">{t('kplusRefreshHint')}</span>
              </span>
            </button>
          )}
        </Group>
      )}
      {kplusSupported() && (['makeUnknown', 'scbUnknown'] as const).map((key) => settings[key === 'makeUnknown' ? 'makeNotif' : 'scbNotif'] && settings[key].length > 0 && (
        <Group key={key} title={t(key)}>
          <p className="px-4 py-3 text-sm text-muted">{t('makeUnknownHint')}</p>
          {settings[key].slice().reverse().map((text) => (
            <p key={text} className="px-4 py-3 text-sm break-words select-text">{text}</p>
          ))}
          <button type="button" onClick={() => setSetting(key, [])} className="min-h-11 w-full px-4 py-3 text-left font-semibold text-accent active:bg-surface-2">
            {t('clear')}
          </button>
        </Group>
      ))}
    </>
  );
}
