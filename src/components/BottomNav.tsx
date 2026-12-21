import { useState } from 'react';
import { ChartPie, History, House, Plus, WalletCards, type LucideIcon } from 'lucide-react';
import { useT, type MessageKey } from '../i18n';

/** Settings opens from the gear on Home, so it has no button here. */
export type Tab = 'home' | 'history' | 'stats' | 'assets' | 'settings';

const TABS: { tab: Tab; label: MessageKey; icon: LucideIcon }[] = [
  { tab: 'home', label: 'navHome', icon: House },
  { tab: 'history', label: 'navHistory', icon: History },
  { tab: 'stats', label: 'navStats', icon: ChartPie },
  { tab: 'assets', label: 'tabAssets', icon: WalletCards },
];

interface BottomNavProps {
  active: Tab;
  onChange: (tab: Tab) => void;
  onAdd: () => void;
}

export function BottomNav({ active, onChange, onAdd }: BottomNavProps) {
  const t = useT();
  // Bumped on each tap to replay the ripple + spin.
  const [ripple, setRipple] = useState(0);
  const item = ({ tab, label, icon: I }: (typeof TABS)[number]) => {
    const on = tab === active;
    return (
      <button
        key={tab}
        type="button"
        onClick={() => onChange(tab)}
        aria-current={on ? 'page' : undefined}
        className={`flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1 text-[11px] font-semibold transition ${on ? 'text-accent' : 'text-muted'}`}
      >
        <I size={22} strokeWidth={on ? 2.25 : 1.75} />
        {t(label)}
      </button>
    );
  };

  return (
    // z-[25]: the raised add button must sit above Home's recent sheet (z-20), below the entry screen (z-30).
    <nav className="relative z-[25] border-t border-surface-2 bg-surface pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-md items-end">
        {TABS.slice(0, 2).map(item)}
        <div className="flex flex-1 justify-center">
          <button
            type="button"
            onClick={() => {
              setRipple((n) => n + 1);
              navigator.vibrate?.(10);
              onAdd();
            }}
            aria-label={t('addEntry')}
            className="fab relative -mt-7 mb-1 flex h-16 w-16 items-center justify-center rounded-full text-on-accent ring-4 ring-bg"
          >
            {ripple > 0 && <span key={`ripple-${ripple}`} className="fab-ripple" aria-hidden />}
            <Plus key={`plus-${ripple}`}size={32} strokeWidth={2.5} className={`relative ${ripple > 0 ? 'fab-spin' : ''}`} />
          </button>
        </div>
        {TABS.slice(2).map(item)}
      </div>
    </nav>
  );
}
