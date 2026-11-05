import { useEffect, useState } from 'react';
import { useSettings } from '../db/settings';
import { useT } from '../i18n';

let cached: Promise<string | undefined> | undefined;

/** Emulator/build names ("sdk_gphone64_x86_64") aren't something a person would call themselves. */
export const isGenericDeviceName = (name: string) => /sdk_gphone|generic|emulator|^android$/i.test(name);

/**
 * The phone's own name from Capacitor's Device API (e.g. "iPhone ของสมชาย", or the name set in
 * Android Settings → About phone). Undefined on the web/desktop, where browsers don't expose it.
 */
export function loadDeviceName(): Promise<string | undefined> {
  cached ??= import('@capacitor/device')
    .then(({ Device }) => Device.getInfo())
    .then((info) => {
      const name = info.name?.trim();
      return name && !isGenericDeviceName(name) ? name : undefined;
    })
    .catch(() => undefined);
  return cached;
}

export function useDeviceName(): string | undefined {
  const [name, setName] = useState<string>();
  useEffect(() => {
    let alive = true;
    loadDeviceName().then((n) => alive && setName(n));
    return () => {
      alive = false;
    };
  }, []);
  return name;
}

/** Build-time fallback name for platforms without a device name (VITE_DEFAULT_NAME in .env.local). */
export const configuredDefaultName = (): string | undefined => import.meta.env.VITE_DEFAULT_NAME?.trim() || undefined;

/** The name to show: the one the rider set, else the phone's own name, else the configured or generic "Rider". */
export function useProfileName(): string {
  const t = useT();
  const { userName } = useSettings();
  const device = useDeviceName();
  return userName || device || configuredDefaultName() || t('defaultName');
}
