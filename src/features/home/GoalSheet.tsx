import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { AmountField } from '../../components/numpad/AmountField';
import { setSetting } from '../../db/settings';
import { resetMonthlyGoal, setMonthlyGoal } from '../../db/monthlyGoals';
import { resetWeeklyGoal, restartedPeriod, setTimedGoal, startOfWeek } from '../../db/timedGoals';
import type { Satang } from '../../db/types';
import { DateTimePickerSheet } from '../../components/DateTimePickerSheet';
import { useT } from '../../i18n';
import { formatBaht, satangToInput, toSatang } from '../../lib/money';
import { formatShortDate, startOfDay, startOfMonth } from '../../lib/datetime';

interface GoalSheetProps {
  open: boolean;
  goal: Satang;
  /** Which goal this edits. Saving 0 turns the goal off. */
  period?: 'daily' | 'weekly' | 'monthly' | 'timed';
  startDate?: number;
  endDate?: number;
  /** Weekly/monthly: when this goal was reset, if it was. */
  resetAt?: number;
  onClose: () => void;
}

export function GoalSheet({ open, goal, period = 'daily', startDate: initialStartDate, endDate: initialEndDate, resetAt, onClose }: GoalSheetProps) {
  const t = useT();
  const [value, setValue] = useState('');
  const [startDate, setStartDate] = useState(() => initialStartDate ?? startOfWeek());
  const [endDate, setEndDate] = useState(() => initialEndDate ? startOfDay(initialEndDate) : startOfDay(Date.now() + 7 * 86_400_000));
  /** The new dates being offered after tapping Reset; undefined = not asking. */
  const [restart, setRestart] = useState<{ startDate: number; endDate: number }>();
  const [datePicker, setDatePicker] = useState<'start' | 'end'>();

  // Start from the current goal each time the sheet opens.
  useEffect(() => {
    if (open) {
      setRestart(undefined);
      setValue(goal > 0 ? satangToInput(goal) : '');
      if (initialStartDate) setStartDate(initialStartDate);
      if (initialEndDate) setEndDate(startOfDay(initialEndDate));
    }
  }, [open, goal, initialStartDate, initialEndDate]);

  const save = async () => {
    if (period === 'monthly') await setMonthlyGoal(toSatang(value));
    else if (period === 'weekly') {
      const start = startOfWeek();
      await setTimedGoal('weekly', toSatang(value), start, start + 7 * 86_400_000 - 1);
    } else if (period === 'timed') {
      await setTimedGoal('custom', toSatang(value), startDate, endDate + 86_400_000 - 1);
    }
    else await setSetting('dailyGoal', toSatang(value));
    onClose();
  };

  /** The period a reset would give: a deadline goal moves on; a week or month keeps its calendar end. */
  const nextPeriod = () => {
    const now = Date.now();
    if (period === 'weekly') return { startDate: now, endDate: startOfWeek(now) + 7 * 86_400_000 - 1 };
    if (period === 'monthly') return { startDate: now, endDate: startOfMonth(now, 1) - 1 };
    if (period === 'timed' && initialStartDate !== undefined && initialEndDate !== undefined) return restartedPeriod(initialStartDate, initialEndDate, now);
    return undefined;
  };
  const canReset = goal > 0 && period !== 'daily';

  const reset = async () => {
    const next = nextPeriod();
    if (!next) return;
    if (period === 'weekly') await resetWeeklyGoal(next.startDate);
    else if (period === 'monthly') await resetMonthlyGoal(next.startDate);
    else await setTimedGoal('custom', goal, next.startDate, next.endDate);
    onClose();
  };

  const undoReset = async () => {
    if (period === 'weekly') await resetWeeklyGoal(undefined);
    else await resetMonthlyGoal(undefined);
    onClose();
  };

  const title = period === 'monthly' ? 'monthlyGoalTitle'
    : period === 'weekly' ? 'weeklyGoalTitle'
    : period === 'timed' ? 'timedGoalTitle'
    : 'goalTitle';

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title={t(title)}>
        <div className="px-2">
          {period === 'timed' && (
            <div className="mb-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setDatePicker('start')} className="rounded-xl bg-surface-2 px-3 py-3 text-left">
                <span className="block text-xs text-muted">{t('goalStartDate')}</span>
                <span className="mt-0.5 block font-semibold">{formatShortDate(startDate, t.locale)}</span>
              </button>
              <button type="button" onClick={() => setDatePicker('end')} className="rounded-xl bg-surface-2 px-3 py-3 text-left">
                <span className="block text-xs text-muted">{t('goalEndDate')}</span>
                <span className="mt-0.5 block font-semibold">{formatShortDate(endDate, t.locale)}</span>
              </button>
            </div>
          )}
          {open && <AmountField value={value} onChange={setValue} onSubmit={save} colorClass="text-accent" autoFocus />}
          <button type="button" onClick={save} disabled={period === 'timed' && endDate < startOfDay(startDate)} className="mt-3 w-full rounded-2xl bg-accent py-3.5 font-bold text-on-accent active:scale-[0.98] disabled:opacity-40">
            {t('save')}
          </button>
          {canReset && (
            restart ? (
              <div className="mt-3 rounded-2xl bg-surface-2 p-3">
                <p className="font-semibold">
                  {t('goalResetAsk', { amount: formatBaht(goal), from: formatShortDate(restart.startDate, t.locale), to: formatShortDate(restart.endDate, t.locale) })}
                </p>
                <p className="mt-0.5 text-sm text-muted">{t(period === 'monthly' ? 'goalResetHintMonth' : 'goalResetHint')}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setRestart(undefined)} className="min-h-11 rounded-xl bg-surface-3 font-semibold active:scale-[0.98]">
                    {t('cancel')}
                  </button>
                  <button type="button" onClick={reset} className="min-h-11 rounded-xl bg-accent font-bold text-on-accent active:scale-[0.98]">
                    {t('goalReset')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRestart(nextPeriod())}
                className="mt-1 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl font-semibold text-accent active:bg-surface-2"
              >
                <RotateCcw size={18} />
                {t('goalResetStart')}
              </button>
            )
          )}
          {canReset && resetAt !== undefined && !restart && (
            <button type="button" onClick={undoReset} className="min-h-11 w-full rounded-2xl text-sm font-semibold text-muted active:bg-surface-2">
              {t(period === 'weekly' ? 'goalResetUndoWeek' : 'goalResetUndoMonth', { date: formatShortDate(resetAt, t.locale) })}
            </button>
          )}
        </div>
      </BottomSheet>
      {period === 'timed' && (
        <DateTimePickerSheet
          open={datePicker !== undefined}
          value={datePicker === 'start' ? startDate : endDate}
          dateOnly
          title={datePicker === 'start' ? t('goalStartDate') : t('goalEndDate')}
          onClose={() => setDatePicker(undefined)}
          onPick={(ms) => datePicker === 'start' ? setStartDate(ms) : setEndDate(ms)}
        />
      )}
    </>
  );
}
