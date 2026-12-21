import { StrictMode, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '@fontsource/noto-sans-thai/400.css';
import '@fontsource/noto-sans-thai/600.css';
import '@fontsource/noto-sans-thai/700.css';
import '../index.css';
import { BottomNav } from '../components/BottomNav';
import { GoalCard } from '../features/home/GoalCard';
import { RECENT_PEEK, RecentSheet } from '../features/home/RecentSheet';
import { TodayCard } from '../features/home/TodayCard';
import { formatLongDate } from '../lib/datetime';
import { CATEGORIES, NOW, RECENT, scenario, type Scenario } from './goalsMock';

const SCENARIOS: [Scenario, string][] = [
  ['mock', 'ตามภาพ'],
  ['achieved', 'สำเร็จ (achieved)'],
  ['on-track', 'ตามแผน (on-track)'],
  ['behind', 'ช้ากว่าแผน (behind)'],
  ['negative', 'ติดลบ (negative)'],
];
const BALANCES = [['เงินสด', '฿1,250'], ['สินทรัพย์', '฿18,400'], ['หนี้สิน', '฿6,000']];
const noop = () => undefined;

function initialScenario(): Scenario {
  const s = new URLSearchParams(location.search).get('state');
  return SCENARIOS.find(([key]) => key === s)?.[0] ?? 'mock';
}

/** Home as it would look with the new cards, using the real sheet and navigation around mock data. */
function GoalsPrototype() {
  const [state, setState] = useState(initialScenario);
  const { summary, goals, dailyTarget } = scenario(state);

  return (
    <div className="h-app flex flex-col">
      <main className="flex-1 overflow-y-auto">
        <div className="relative mx-auto h-full max-w-md overflow-hidden">
          <div
            data-testid="scroll"
            className="h-full overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))]"
            style={{ paddingBottom: RECENT_PEEK + 8 }}
          >
            <header>
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-xl font-bold">สวัสดี ไรเดอร์</h1>
                  <p className="text-sm text-muted">{formatLongDate(NOW, 'th-TH')}</p>
                </div>
                <img src="/icon.svg" alt="" className="h-11 w-11 shrink-0 rounded-full" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {BALANCES.map(([label, amount]) => (
                  <div key={label} className="min-w-0 rounded-2xl bg-surface px-3 py-2.5">
                    <div className="truncate text-xs font-semibold text-muted">{label}</div>
                    <div className="mt-0.5 truncate font-bold tabular-nums">{amount}</div>
                  </div>
                ))}
              </div>
            </header>
            <div className="mt-2 space-y-2">
              <TodayCard summary={summary} target={dailyTarget} />
              {/* Re-keyed so rows expanded in one scenario start folded in the next. */}
              <GoalCard key={state} goals={goals} now={NOW} />
            </div>
          </div>
          <RecentSheet
            txs={RECENT}
            categories={CATEGORIES}
            accounts={new Map()}
            tags={new Map()}
            onSeeAll={noop}
            onEdit={noop}
            onQuickAdd={noop}
          />
        </div>
      </main>
      <BottomNav active="home" onChange={noop} onAdd={noop} />

      {/* Outside #root, so on a desktop it sits beside the phone frame instead of inside it. */}
      {createPortal(
        <details className="fixed top-2 right-2 z-50 rounded-2xl bg-surface-2 text-sm shadow-lg" open={window.innerWidth >= 900}>
          <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold">ทดสอบ state</summary>
          <fieldset className="px-4 pb-3">
            <legend className="sr-only">เลือก state ของเป้าหมาย</legend>
            {SCENARIOS.map(([key, label]) => (
              <label key={key} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input type="radio" name="state" value={key} checked={state === key} onChange={() => setState(key)} />
                {label}
              </label>
            ))}
          </fieldset>
        </details>,
        document.body,
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GoalsPrototype />
  </StrictMode>,
);
