import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { BottomNav, type Tab } from './components/BottomNav';
import { Toast, type ToastMessage } from './components/Toast';
import { db } from './db/db';
import { setSetting, useApplyTheme, useSettings } from './db/settings';
import { deleteTransaction, purgeTrash, restoreTransaction } from './db/transactions';
import { deleteRule, runDueRules } from './db/recurring';
import type { AccountKind, RecurringRule, Transaction } from './db/types';
import { BalanceDetailScreen } from './features/home/BalanceDetailScreen';
import { useT } from './i18n';
import { EntryScreen } from './features/entry/EntryScreen';
import { HistoryScreen, type HistoryFilter } from './features/history/HistoryScreen';
import { HomeScreen } from './features/home/HomeScreen';
import { FirstRunName } from './features/settings/FirstRunName';
import { SettingsScreen } from './features/settings/SettingsScreen';
import { StatsScreen } from './features/stats/StatsScreen';
import { backupReminderDue, runAutoBackup } from './lib/autoBackup';
import { popBack, pushBack } from './lib/backStack';
import { syncDailyReminder } from './lib/notifications';
import { onSlipShared, slipShareSupported, takeSharedSlip } from './lib/slip/share';
import { autoScanSupported, runSlipScan } from './lib/slip/autoImport';
import { runKPlusImport } from './lib/kplusIncome';
import type { SlipReading } from './lib/slip/readSlip';
import { signedAmount } from './lib/ledger';
import { categoryLabel } from './lib/categories';
import { formatBaht } from './lib/money';

type EntryState = {
  initialAmount?: string;
  editing?: Transaction;
  editingRule?: RecurringRule;
  closing?: boolean;
  /** Opened from the nav's add button: grows out of it instead of sliding up. */
  fromFab?: boolean;
  /** A slip image shared into the app, read as soon as the screen opens. */
  slipFile?: File;
  /** A slip from the auto-import inbox (already read) and its inbox id. */
  slipReading?: SlipReading;
  inboxId?: string;
  /**
   * Unique per opening: a new entry opened while the previous one is still animating closed
   * must get a fresh screen, not the old one's typed-in state.
   */
  openId: number;
};

let entryOpenCount = 0;
const opened = (e: Omit<EntryState, 'openId'>): EntryState => ({ ...e, openId: ++entryOpenCount });

const ENTRY_ANIMATION = {
  slide: { open: 'slide-up 240ms cubic-bezier(.2,.8,.2,1)', close: 'slide-down 180ms cubic-bezier(.4,0,1,1) forwards' },
  fab: { open: 'reveal-from-fab 340ms cubic-bezier(.2,.8,.2,1)', close: 'hide-into-fab 220ms cubic-bezier(.4,0,1,1) forwards' },
};

/** Android hardware Back: close the top layer, then go Home, then background the app (never quit). */
function useAndroidBack(onRoot: () => boolean) {
  const handler = useRef(onRoot);
  handler.current = onRoot;
  useEffect(() => {
    let remove: (() => void) | undefined;
    let cancelled = false;
    if (!Capacitor.isNativePlatform()) return;
    (async () => {
      const { App: CapApp } = await import('@capacitor/app');
      const listener = await CapApp.addListener('backButton', () => {
        if (popBack() || handler.current()) return;
        CapApp.minimizeApp();
      });
      if (cancelled) listener.remove();
      else remove = () => listener.remove();
    })();
    return () => {
      cancelled = true;
      remove?.();
    };
  }, []);
}

/** Creates recurring entries that came due: on start, on returning to the app, and every minute. */
function useRecurringRunner() {
  useEffect(() => {
    const run = () => {
      runDueRules().catch(() => {
        // Retried on the next tick; a failed catch-up must never break the app.
      });
    };
    run();
    purgeTrash().catch(() => undefined);
    const id = setInterval(run, 60_000);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}

/** Android "Share → Me2": a slip image shared from another app opens a new entry that reads it. */
function useSharedSlips(onSlip: (file: File) => void) {
  const handler = useRef(onSlip);
  handler.current = onSlip;
  useEffect(() => {
    if (!slipShareSupported()) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const take = () => {
      takeSharedSlip()
        .then((file) => file && !cancelled && handler.current(file))
        .catch(() => {
          // An unreadable share is dropped; the app itself keeps working.
        });
    };
    take(); // shared while the app was closed
    onSlipShared(take).then((off) => (cancelled ? off() : (unsubscribe = off)));
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);
}

/** Gallery auto-import: on start, on returning to the app, and every 30 seconds while open. */
function useSlipAutoScan(onResult: (r: { saved: number; inbox: number }) => void) {
  const handler = useRef(onResult);
  handler.current = onResult;
  useEffect(() => {
    if (!autoScanSupported()) return;
    const run = () => {
      runSlipScan()
        .then((r) => r && (r.saved || r.inbox) && handler.current(r))
        .catch(() => {
          // Retried on the next tick.
        });
      // K PLUS "money in" notifications queued while the app was closed.
      runKPlusImport()
        .then((n) => n && handler.current({ saved: n, inbox: 0 }))
        .catch(() => undefined);
    };
    run();
    const id = setInterval(run, 30_000);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
}

/**
 * Daily backup file (Android / Windows app) on start and on returning to the app; where that isn't
 * possible, a reminder after 14 days without any backup.
 */
function useAutoBackup(onRemind: () => void) {
  const handler = useRef(onRemind);
  handler.current = onRemind;
  useEffect(() => {
    const run = async () => {
      const done = await runAutoBackup().catch(() => false);
      if (done) return;
      const get = async (key: 'lastBackupAt' | 'backupRemindedAt' | 'driveLastBackup') => ((await db.settings.get(key))?.value as number | undefined) ?? 0;
      const now = Date.now();
      const last = Math.max(await get('lastBackupAt'), await get('driveLastBackup'));
      if (backupReminderDue(now, last, await get('backupRemindedAt'), (await db.transactions.count()) > 0)) {
        await setSetting('backupRemindedAt', now);
        handler.current();
      }
    };
    run().catch(() => undefined);
    const onVisible = () => document.visibilityState === 'visible' && run().catch(() => undefined);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
}

/** Keeps the scheduled daily reminder in line with its settings (and the current language). */
function useReminderSync() {
  const t = useT();
  const { reminderEnabled, reminderTime, soundChannelId } = useSettings();
  useEffect(() => {
    syncDailyReminder(reminderEnabled, reminderTime, soundChannelId, { title: t('reminderTitle'), body: t('reminderBody') })
      .catch(() => {
        // Permission revoked or plugin unavailable: the Settings switch still reflects the choice.
      });
  }, [reminderEnabled, reminderTime, soundChannelId, t]);
}

export function App() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('home');
  /** undefined = closed. */
  const [entry, setEntry] = useState<EntryState>();
  /** Home's "Total assets / liabilities" breakdown page. */
  const [balanceKind, setBalanceKind] = useState<AccountKind>();
  /** History filtered from a Stats category row. */
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>();
  const [toast, setToast] = useState<ToastMessage>();

  useApplyTheme();
  useRecurringRunner();
  useReminderSync();
  useSharedSlips((slipFile) => setEntry(opened({ initialAmount: '', slipFile })));
  useAutoBackup(() => setToast({
    id: Date.now(),
    text: t('backupReminder'),
    action: { label: t('backupNow'), onClick: () => changeTab('settings') },
  }));
  useSlipAutoScan((r) => showToast(t('slipAutoResult', { saved: r.saved, inbox: r.inbox })));
  const openSlipInbox = useCallback(async () => {
    const item = await db.slipInbox.orderBy('addedAt').first();
    if (item) setEntry(opened({ initialAmount: '', slipReading: item.reading as SlipReading, inboxId: item.id }));
  }, []);

  const changeTab = useCallback((next: Tab) => {
    setBalanceKind(undefined);
    setHistoryFilter(undefined);
    setTab(next);
  }, []);
  const closeBalances = useCallback(() => setBalanceKind(undefined), []);
  useEffect(() => (balanceKind ? pushBack(closeBalances) : undefined), [balanceKind, closeBalances]);

  const drillToHistory = useCallback((filter: HistoryFilter) => {
    setBalanceKind(undefined);
    setTab('history');
    setHistoryFilter(filter);
  }, []);
  // Back from a drill-down returns to Stats.
  const backToStats = useCallback(() => {
    setHistoryFilter(undefined);
    setTab('stats');
  }, []);
  useEffect(() => (historyFilter ? pushBack(backToStats) : undefined), [historyFilter, backToStats]);

  const openEntry = useCallback((initialAmount = '') => setEntry(opened({ initialAmount })), []);
  /** Plays the slide-down animation, then unmounts (see onAnimationEnd). */
  const closeEntry = useCallback(() => setEntry((e) => (e ? { ...e, closing: true } : e)), []);
  const clearToast = useCallback(() => setToast(undefined), []);
  const showToast = useCallback((text: string) => setToast({ id: Date.now(), text }), []);

  // The entry screen is a Back layer too.
  const entryOpen = !!entry && !entry.closing;
  useEffect(() => (entryOpen ? pushBack(closeEntry) : undefined), [entryOpen, closeEntry]);

  useAndroidBack(() => {
    if (tab === 'home') return false;
    changeTab('home');
    return true;
  });

  const deleteWithUndo = useCallback(async (tx: Transaction) => {
    setEntry(undefined);
    const deleted = await deleteTransaction(tx.id);
    if (!deleted) return;
    const accountName = async (id?: string) => (id && (await db.accounts.get(id))?.name) || '';
    const category = deleted.categoryId ? await db.categories.get(deleted.categoryId) : undefined;
    const categoryMap = category
      ? new Map((await db.categories.toArray()).map((item) => [item.id, item]))
      : new Map();
    const name = deleted.type === 'transfer'
      ? `${t.display(await accountName(deleted.paymentAccountId))} → ${t.display(await accountName(deleted.accountId))}`
      : category
        ? categoryLabel(category, categoryMap, t.display)
        : t.display(await accountName(deleted.accountId));
    setToast({
      id: Date.now(),
      text: `${t('deleted')} · ${name} ${formatBaht(signedAmount(deleted), { signed: deleted.type !== 'transfer' })}`,
      action: { label: t('undo'), onClick: () => restoreTransaction(deleted) },
    });
  }, [t]);

  return (
    <div className="h-app flex flex-col">
      <main className="flex-1 overflow-y-auto">
        {/* Keyed by tab so each switch fades in. */}
        <div key={`${tab}-${balanceKind ?? ''}-${historyFilter?.categoryId ?? ''}`} className="h-full" style={{ animation: 'fade-in 180ms ease-out' }}>
          {tab === 'home' && balanceKind && <BalanceDetailScreen kind={balanceKind} onBack={closeBalances} />}
          {tab === 'home' && !balanceKind && (
            <HomeScreen
              onQuickAdd={openEntry}
              onSeeAll={() => changeTab('history')}
              onEditTransaction={(tx) => setEntry(opened({ editing: tx }))}
              onOpenBalances={setBalanceKind}
              onOpenSlipInbox={openSlipInbox}
              keyboardEnabled={!entry}
            />
          )}
          {tab === 'history' && (
            <HistoryScreen
              onEdit={(tx) => setEntry(opened({ editing: tx }))}
              onDelete={deleteWithUndo}
              filter={historyFilter}
              onClearFilter={() => setHistoryFilter(undefined)}
              onToast={showToast}
            />
          )}
          {tab === 'stats' && <StatsScreen onDrill={drillToHistory} />}
          {tab === 'settings' && <SettingsScreen
              onToast={showToast}
              onEditRule={(rule) => setEntry(opened({ editingRule: rule }))}
              onEditTransaction={(tx) => setEntry(opened({ editing: tx }))}
            />}
        </div>
      </main>

      <BottomNav active={tab} onChange={changeTab} onAdd={() => setEntry(opened({ initialAmount: '', fromFab: true }))} />

      {entry && (
        <div
          className="fixed inset-0 z-30 bg-bg"
          style={{ animation: ENTRY_ANIMATION[entry.fromFab ? 'fab' : 'slide'][entry.closing ? 'close' : 'open'] }}
          onAnimationEnd={(e) => e.target === e.currentTarget && entry.closing && setEntry(undefined)}
        >
          <EntryScreen
            key={entry.openId}
            slipFile={entry.slipFile}
            slipReading={entry.slipReading}
            onSlipDiscard={entry.inboxId ? () => db.slipInbox.delete(entry.inboxId!) : undefined}
            initialAmount={entry.initialAmount}
            editing={entry.editing}
            editingRule={entry.editingRule}
            onClose={closeEntry}
            onDelete={deleteWithUndo}
            onDeleteRule={async (rule) => {
              setEntry(undefined);
              await deleteRule(rule.id);
              showToast(t('ruleDeleted'));
            }}
            onError={showToast}
            onSaved={(text) => {
              if (entry.inboxId) db.slipInbox.delete(entry.inboxId);
              closeEntry();
              showToast(text);
            }}
          />
        </div>
      )}

      <FirstRunName />
      <Toast toast={toast} onDone={clearToast} />
    </div>
  );
}
