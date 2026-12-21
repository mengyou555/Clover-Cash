import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BellRing, ChevronRight, CreditCard, DatabaseBackup, Gauge, HandCoins, LayoutGrid, Palette, PiggyBank, Receipt, Repeat, Tags, Target,
  Trash2, UserRound, Zap, type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { db } from '../../db/db';
import { useMonthlyGoal } from '../../db/monthlyGoals';
import { useDayStart } from '../../db/queries';
import { useSettings } from '../../db/settings';
import { useTimedGoal } from '../../db/timedGoals';
import type { RecurringRule, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { pushBack } from '../../lib/backStack';
import { hasLimit } from '../../lib/limits';
import { formatShortDate } from '../../lib/datetime';
import { useProfileName } from '../../lib/deviceName';
import { findPalette } from '../../lib/theme';
import { AutoImportSettings, autoImportSupported } from './AutoImportSettings';
import { DataSettings } from './DataSettings';
import { DisplaySettings } from './DisplaySettings';
import { GoalSettings } from './GoalSettings';
import { LimitSettings } from './LimitSettings';
import type { ManageKind } from './ItemEditorSheet';
import { MANAGE_TITLES, ManageListScreen } from './ManageListScreen';
import { NameSheet } from './NameSheet';
import { NotificationsGroup } from './NotificationsGroup';
import { RecurringScreen } from './RecurringScreen';
import { Group, Row } from './SettingsRows';
import { TagManagerScreen } from './TagManagerScreen';
import { TrashScreen } from './TrashScreen';

const MANAGE_ROWS: { kind: ManageKind; icon: LucideIcon }[] = [
  { kind: 'expense', icon: Receipt },
  { kind: 'income', icon: HandCoins },
  { kind: 'asset', icon: PiggyBank },
  { kind: 'liability', icon: CreditCard },
];

type Page =
  | 'goals' | 'limits' | 'lists' | 'recurring' | 'tags' | 'display' | 'notifications' | 'autoImport' | 'data' | 'trash'
  | { manage: ManageKind };

interface SettingsScreenProps {
  onBack: () => void;
  onToast: (text: string) => void;
  /** Opens a recurring rule in the entry editor. */
  onEditRule: (rule: RecurringRule) => void;
  /** Opens an entry (e.g. from an account's history) in the editor. */
  onEditTransaction: (tx: Transaction) => void;
}

/** A short menu that fits one screen; the controls themselves live one level down. */
export function SettingsScreen({ onBack, onToast, onEditRule, onEditTransaction }: SettingsScreenProps) {
  const t = useT();
  const settings = useSettings();
  const dayStart = useDayStart();
  const monthlyGoal = useMonthlyGoal(dayStart);
  const weeklyGoal = useTimedGoal('weekly', dayStart);
  const timedGoal = useTimedGoal('custom', dayStart);
  const profileName = useProfileName();
  const [nameOpen, setNameOpen] = useState(false);
  /** Open pages, innermost last; empty = the menu. */
  const [path, setPath] = useState<Page[]>([]);
  const page = path.at(-1);
  const open = (next: Page) => setPath((p) => [...p, next]);
  const back = () => setPath((p) => p.slice(0, -1));
  useEffect(() => (path.length ? pushBack(() => setPath((p) => p.slice(0, -1))) : undefined), [path]);
  // Every page shares the app's scroll area, so each starts from the top.
  useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
  }, [path]);

  const trashCount = useLiveQuery(() => db.trash.count(), []);
  const tagCount = useLiveQuery(() => db.tags.count(), []);
  const counts = useLiveQuery(async () => {
    const [cats, accs, rules] = await Promise.all([db.categories.toArray(), db.accounts.toArray(), db.recurring.count()]);
    const n: Record<string, number> = { recurring: rules, limits: cats.filter(hasLimit).length };
    for (const x of [...cats.filter((c) => !c.system), ...accs]) if (!x.archived) n[x.kind] = (n[x.kind] ?? 0) + 1;
    return n;
  }, []);

  if (page === 'trash') return <TrashScreen onBack={back} onToast={onToast} />;
  if (page === 'tags') return <TagManagerScreen onBack={back} onToast={onToast} />;
  if (page === 'recurring') return <RecurringScreen onBack={back} onToast={onToast} onEdit={onEditRule} />;
  if (typeof page === 'object') return <ManageListScreen kind={page.manage} onBack={back} onToast={onToast} onEditTransaction={onEditTransaction} />;

  if (page === 'goals') return <SubPage title={t('goals')} onBack={back}><GoalSettings /></SubPage>;
  if (page === 'limits') return <SubPage title={t('limits')} onBack={back}><LimitSettings /></SubPage>;
  if (page === 'display') return <SubPage title={t('display')} onBack={back}><DisplaySettings /></SubPage>;
  if (page === 'notifications') return <SubPage title={t('notifications')} onBack={back}><NotificationsGroup onToast={onToast} /></SubPage>;
  if (page === 'autoImport') return <SubPage title={t('autoRecord')} onBack={back}><AutoImportSettings onToast={onToast} /></SubPage>;
  if (page === 'data') return <SubPage title={t('backupAndExport')} onBack={back}><DataSettings onToast={onToast} /></SubPage>;
  if (page === 'lists') {
    return (
      <SubPage title={t('catsAndAccounts')} onBack={back}>
        <Group>
          {MANAGE_ROWS.map(({ kind, icon }) => (
            <Row key={kind} icon={icon} label={t(MANAGE_TITLES[kind])} value={String(counts?.[kind] ?? '')} onClick={() => open({ manage: kind })} />
          ))}
        </Group>
      </SubPage>
    );
  }

  const goalCount = [settings.dailyGoal, weeklyGoal?.targetAmount, monthlyGoal, timedGoal?.targetAmount].filter(Boolean).length;
  const onOff = (on: boolean) => t(on ? 'settingOn' : 'settingOff');

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={t('navSettings')} onBack={onBack} />

      <button
        type="button"
        onClick={() => setNameOpen(true)}
        className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-surface px-4 py-3 text-left active:bg-surface-2"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
          <UserRound size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">{t('name')}</span>
          <span className="block truncate text-lg font-bold">{profileName}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-muted" />
      </button>

      <Group>
        <Row icon={Target} label={t('goals')} value={goalCount ? t('goalsSet', { n: goalCount }) : '—'} onClick={() => open('goals')} />
        <Row icon={Gauge} label={t('limits')} value={counts?.limits ? t('limitsSet', { n: counts.limits }) : '—'} onClick={() => open('limits')} />
        <Row icon={LayoutGrid} label={t('catsAndAccounts')} onClick={() => open('lists')} />
        <Row icon={Repeat} label={t('recurring')} value={counts?.recurring ? String(counts.recurring) : ''} onClick={() => open('recurring')} />
        <Row icon={Tags} label={t('tags')} value={tagCount ? String(tagCount) : ''} onClick={() => open('tags')} />
      </Group>

      <Group>
        <Row icon={Palette} label={t('display')} value={findPalette(settings.palette).name[t.lang === 'th' ? 0 : 1]} onClick={() => open('display')} />
        <Row icon={BellRing} label={t('notifications')} value={settings.reminderEnabled ? settings.reminderTime : onOff(false)} onClick={() => open('notifications')} />
        {autoImportSupported() && (
          <Row icon={Zap} label={t('autoRecord')} value={onOff(settings.slipAutoScan || settings.kplusNotif || settings.makeNotif || settings.scbNotif)} onClick={() => open('autoImport')} />
        )}
      </Group>

      <Group>
        <Row
          icon={DatabaseBackup}
          label={t('backupAndExport')}
          value={settings.lastBackupAt ? formatShortDate(settings.lastBackupAt, t.locale) : ''}
          onClick={() => open('data')}
        />
        <Row icon={Trash2} label={t('trash')} value={trashCount ? String(trashCount) : ''} onClick={() => open('trash')} />
      </Group>

      <NameSheet open={nameOpen} name={settings.userName} placeholder={profileName} onClose={() => setNameOpen(false)} />
    </div>
  );
}

function SubPage({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={title} onBack={onBack} />
      {children}
    </div>
  );
}
