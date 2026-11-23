import { useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarRange, Check, ChevronRight, CreditCard, FileSpreadsheet, FolderOpen, HandCoins, PiggyBank, Receipt, Repeat, Save,
  ArchiveRestore, BellRing, ScanText, Trash2, Target, UserRound, RotateCcw, type LucideIcon,
  Tags,
} from 'lucide-react';
import { BackupError, backupFileName, createBackup, parseBackup, serializeBackup, type BackupFile } from '../../db/backup';
import type { RecurringRule, Transaction } from '../../db/types';
import { useProfileName } from '../../lib/deviceName';
import { saveFile } from '../../lib/exportFile';
import { autoScanSupported, requestPhotoAccess } from '../../lib/slip/autoImport';
import { autoBackupSupported, backupFolderLabel, runAutoBackup } from '../../lib/autoBackup';
import { kplusAccessGranted, kplusSupported, openKPlusAccessSettings, runKPlusImport } from '../../lib/kplusIncome';
import { RESTORE_ERRORS } from './DriveSheet';
import { RestoreSheet } from './RestoreSheet';
import { ResetSettingsSheet } from './ResetSettingsSheet';
import { PageHeader } from '../../components/PageHeader';
import { Segmented } from '../../components/Segmented';
import { db } from '../../db/db';
import { setSetting, useSettings } from '../../db/settings';
import type { Settings } from '../../db/types';
import { useT } from '../../i18n';
import { formatBaht } from '../../lib/money';
import { ACCENTS, findAccent, PALETTES, resolveDark } from '../../lib/theme';
import { GoalSheet } from '../home/GoalSheet';
import { ExportSheet } from './ExportSheet';
import type { ManageKind } from './ItemEditorSheet';
import { MANAGE_TITLES, ManageListScreen } from './ManageListScreen';
import { NameSheet } from './NameSheet';
import { NotificationsGroup } from './NotificationsGroup';
import { RecurringScreen } from './RecurringScreen';
import { TrashScreen } from './TrashScreen';
import { TagManagerScreen } from './TagManagerScreen';

const MANAGE_ROWS: { kind: ManageKind; icon: LucideIcon }[] = [
  { kind: 'expense', icon: Receipt },
  { kind: 'income', icon: HandCoins },
  { kind: 'asset', icon: PiggyBank },
  { kind: 'liability', icon: CreditCard },
];

const LANGUAGE_OPTIONS = [
  { value: 'th' as const, label: 'ไทย' },
  { value: 'en' as const, label: 'English' },
];

type Sheet = 'name' | 'goal' | 'monthlyGoal' | 'export';
type Page = { manage: ManageKind } | 'recurring' | 'trash' | 'tags';

interface SettingsScreenProps {
  onToast: (text: string) => void;
  /** Opens a recurring rule in the entry editor. */
  onEditRule: (rule: RecurringRule) => void;
  /** Opens an entry (e.g. from an account's history) in the editor. */
  onEditTransaction: (tx: Transaction) => void;
}

export function SettingsScreen({ onToast, onEditRule, onEditTransaction }: SettingsScreenProps) {
  const t = useT();
  const settings = useSettings();
  const profileName = useProfileName();
  const [page, setPage] = useState<Page>();
  const [sheet, setSheet] = useState<Sheet>();
  const [restoreCandidate, setRestoreCandidate] = useState<BackupFile>();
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
  const trashCount = useLiveQuery(() => db.trash.count(), []);
  const tagCount = useLiveQuery(() => db.tags.count(), []);
  const counts = useLiveQuery(async () => {
    const [cats, accs, rules] = await Promise.all([db.categories.toArray(), db.accounts.toArray(), db.recurring.count()]);
    const n: Record<string, number> = { recurring: rules };
    for (const x of [...cats.filter((c) => !c.system), ...accs]) if (!x.archived) n[x.kind] = (n[x.kind] ?? 0) + 1;
    return n;
  }, []);

  if (page === 'trash') return <TrashScreen onBack={() => setPage(undefined)} onToast={onToast} />;
  if (page === 'tags') return <TagManagerScreen onBack={() => setPage(undefined)} onToast={onToast} />;
  if (page === 'recurring') return <RecurringScreen onBack={() => setPage(undefined)} onToast={onToast} onEdit={onEditRule} />;
  if (page) return <ManageListScreen kind={page.manage} onBack={() => setPage(undefined)} onToast={onToast} onEditTransaction={onEditTransaction} />;

  const themeOptions = [
    { value: 'light' as const, label: t('themeLight') },
    { value: 'dark' as const, label: t('themeDark') },
    { value: 'system' as const, label: t('themeSystem') },
  ];
  const accent = findAccent(settings.accent);
  const close = () => setSheet(undefined);

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={t('navSettings')} />

      <Group title={t('profile')}>
        <Row icon={UserRound} label={t('name')} value={profileName} onClick={() => setSheet('name')} />
        <Row
          icon={Target}
          label={t('dailyGoal')}
          value={settings.dailyGoal ? formatBaht(settings.dailyGoal) : '—'}
          onClick={() => setSheet('goal')}
        />
        <Row
          icon={CalendarRange}
          label={t('monthlyGoal')}
          value={settings.monthlyGoal ? formatBaht(settings.monthlyGoal) : '—'}
          onClick={() => setSheet('monthlyGoal')}
        />
      </Group>

      <Group title={t('catsAndAccounts')}>
        {MANAGE_ROWS.map(({ kind, icon }) => (
          <Row
            key={kind}
            icon={icon}
            label={t(MANAGE_TITLES[kind])}
            value={String(counts?.[kind] ?? '')}
            onClick={() => setPage({ manage: kind })}
          />
        ))}
        <Row icon={Repeat} label={t('recurring')} value={counts?.recurring ? String(counts.recurring) : ''} onClick={() => setPage('recurring')} />
        <Row icon={Tags} label={t('tags')} value={tagCount ? String(tagCount) : ''} onClick={() => setPage('tags')} />
      </Group>

      <Group title={t('display')}>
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

      <NotificationsGroup onToast={onToast} />


      <Group title={t('data')}>
        {autoScanSupported() && (
          <button
            type="button"
            role="switch"
            aria-checked={settings.slipAutoScan}
            onClick={async () => {
              if (settings.slipAutoScan) return setSetting('slipAutoScan', false);
              if (!(await requestPhotoAccess())) return onToast(t('slipNoAccess'));
              // Start from the last 24 hours, so today's slips come in too.
              await setSetting('slipScanSince', Date.now() - 86_400_000);
              await setSetting('slipAutoScan', true);
            }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2"
          >
            <ScanText size={20} strokeWidth={1.75} className="text-muted" />
            <span className="flex-1">
              <span className="block font-semibold">{t('slipAutoScan')}</span>
              <span className="block text-sm text-muted">{t('slipAutoScanHint')}</span>
            </span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${settings.slipAutoScan ? 'bg-accent' : 'bg-surface-3'}`}>
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${settings.slipAutoScan ? 'left-6' : 'left-1'}`} />
            </span>
          </button>
        )}
        {kplusSupported() && (
          <Switch
            icon={BellRing}
            label={t('kplusNotif')}
            hint={t('kplusNotifHint')}
            on={settings.kplusNotif}
            onToggle={async () => {
              if (settings.kplusNotif) return setSetting('kplusNotif', false);
              await setSetting('kplusNotif', true);
              if (await kplusAccessGranted()) {
                runKPlusImport().catch(() => undefined);
              } else {
                onToast(t('kplusNeedAccess'));
                await openKPlusAccessSettings();
              }
            }}
          />
        )}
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
        <Row icon={FileSpreadsheet} label={t('exportRow')} onClick={() => setSheet('export')} />
        <Row icon={Trash2} label={t('trash')} value={trashCount ? String(trashCount) : ''} onClick={() => setPage('trash')} />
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

      <NameSheet open={sheet === 'name'} name={settings.userName} placeholder={profileName} onClose={close} />
      <GoalSheet open={sheet === 'goal'} goal={settings.dailyGoal} onClose={close} />
      <GoalSheet open={sheet === 'monthlyGoal'} goal={settings.monthlyGoal} period="monthly" onClose={close} />
      <ExportSheet
        open={sheet === 'export'}
        onClose={close}
        onDone={(msg) => {
          close();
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
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>
      <div className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">{children}</div>
    </section>
  );
}

function Row({ icon: I, label, value, onClick }: { icon: LucideIcon; label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
      <I size={20} strokeWidth={1.75} className="text-muted" />
      <span className="flex-1 font-semibold">{label}</span>
      {value && <span className="max-w-[45%] truncate text-muted tabular-nums">{value}</span>}
      <ChevronRight size={18} className="text-muted" />
    </button>
  );
}

function Switch({ icon: I, label, hint, on, onToggle }: { icon: LucideIcon; label: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
      <I size={20} strokeWidth={1.75} className="text-muted" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-accent' : 'bg-surface-3'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-sm text-muted">{label}</div>
      {children}
    </div>
  );
}
