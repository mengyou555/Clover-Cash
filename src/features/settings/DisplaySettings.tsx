import { Check } from 'lucide-react';
import { Segmented } from '../../components/Segmented';
import { setSetting, useSettings } from '../../db/settings';
import type { Settings } from '../../db/types';
import { useT } from '../../i18n';
import { ACCENTS, findAccent, PALETTES, resolveDark } from '../../lib/theme';
import { Field, Group } from './SettingsRows';

const LANGUAGE_OPTIONS = [
  { value: 'th' as const, label: 'ไทย' },
  { value: 'en' as const, label: 'English' },
];

/** Settings → การแสดงผล: language, light/dark, theme set and (Classic only) accent. */
export function DisplaySettings() {
  const t = useT();
  const settings = useSettings();
  const themeOptions = [
    { value: 'light' as const, label: t('themeLight') },
    { value: 'dark' as const, label: t('themeDark') },
    { value: 'system' as const, label: t('themeSystem') },
  ];
  const accent = findAccent(settings.accent);

  return (
    <Group>
      <div className="space-y-4 p-4">
        <Field label={t('language')}>
          <Segmented label={t('language')} options={LANGUAGE_OPTIONS} value={settings.language} onChange={(v: Settings['language']) => setSetting('language', v)} />
        </Field>
        <Field label={t('theme')}>
          <Segmented label={t('theme')} options={themeOptions} value={settings.theme} onChange={(v: Settings['theme']) => setSetting('theme', v)} />
        </Field>
        <Field label={t('palette')}>
          <div className="grid grid-cols-2 gap-2">
            {PALETTES.map((p) => {
              const on = p.key === settings.palette || (!PALETTES.some((x) => x.key === settings.palette) && p.key === 'classic');
              const v = resolveDark(settings.theme) ? p.dark : p.light;
              const dots = v ? [v['--accent'], v['--accent-2'], v['--income'], v['--expense']] : [accent.dark['--accent'], '#9fc4e6', '#86d9a9', '#f2a097'];
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSetting('palette', p.key)}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left transition active:scale-95 ${on ? 'ring-2 ring-accent' : ''}`}
                  style={{ backgroundColor: v?.['--surface-2'] ?? 'var(--surface-2)', color: v?.['--text'] ?? 'var(--text)' }}
                >
                  <span className="flex -space-x-1.5">
                    {dots.map((c, i) => (
                      <span key={i} className="h-4 w-4 rounded-full ring-2" style={{ backgroundColor: c, '--tw-ring-color': v?.['--surface-2'] ?? 'var(--surface-2)' } as React.CSSProperties} />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.name[t.lang === 'th' ? 0 : 1]}</span>
                  {on && <Check size={16} className="shrink-0" />}
                </button>
              );
            })}
          </div>
        </Field>
        {(settings.palette === 'classic' || !PALETTES.some((x) => x.key === settings.palette)) && <Field label={t('accent')}>
          <div className="flex flex-wrap gap-3">
            {ACCENTS.map((a) => {
              const on = a.key === accent.key;
              return (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => setSetting('accent', a.key)}
                  aria-label={a.name[t.lang === 'th' ? 0 : 1]}
                  aria-pressed={on}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition active:scale-90 ${on ? 'ring-2 ring-text ring-offset-2 ring-offset-surface' : ''}`}
                  style={{ backgroundColor: a.dark['--accent'] }}
                >
                  {on && <Check size={20} strokeWidth={3} style={{ color: a.dark['--on-accent'] }} />}
                </button>
              );
            })}
          </div>
        </Field>}
      </div>
    </Group>
  );
}
