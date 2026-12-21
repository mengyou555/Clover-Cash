import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { applyTheme } from '../lib/theme';
import { db } from './db';
import { DEFAULT_SETTINGS } from './seed';
import type { SettingKey, Settings } from './types';

/** Live settings, falling back to defaults while loading or for keys added in later versions. */
export function useSettings(): Settings {
  const rows = useLiveQuery(() => db.settings.toArray(), []);
  const s: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows ?? []) (s as Record<SettingKey, unknown>)[r.key] = r.value;
  return s;
}

/** Keeps <html> in sync with the theme/accent settings, including live OS theme changes for "system". */
export function useApplyTheme() {
  const rows = useLiveQuery(() => db.settings.bulkGet(['theme', 'accent', 'palette']), []);
  const theme = (rows?.[0]?.value as Settings['theme'] | undefined) ?? DEFAULT_SETTINGS.theme;
  const accent = (rows?.[1]?.value as string | undefined) ?? DEFAULT_SETTINGS.accent;
  const palette = (rows?.[2]?.value as string | undefined) ?? DEFAULT_SETTINGS.palette;
  const loaded = rows !== undefined;

  useEffect(() => {
    if (!loaded) return; // don't flash the defaults over the boot-script theme
    applyTheme(theme, accent, palette);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme(theme, accent, palette);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [loaded, theme, accent, palette]);
}

export function setSetting<K extends SettingKey>(key: K, value: Settings[K]) {
  return db.settings.put({ key, value });
}

export function setAccountBalanceHidden(accountId: string, hidden: boolean) {
  return db.transaction('rw', db.settings, async () => {
    const storedIds = (await db.settings.get('hiddenBalanceAccountIds'))?.value;
    const hiddenIds = new Set<string>(
      Array.isArray(storedIds) ? storedIds.filter((id): id is string => typeof id === 'string') : [],
    );
    if (hidden) hiddenIds.add(accountId);
    else hiddenIds.delete(accountId);
    return db.settings.put({ key: 'hiddenBalanceAccountIds', value: [...hiddenIds] });
  });
}
