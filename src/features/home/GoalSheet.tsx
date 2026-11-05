import { useEffect, useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { AmountField } from '../../components/numpad/AmountField';
import { setSetting } from '../../db/settings';
import type { Satang } from '../../db/types';
import { useT } from '../../i18n';
import { satangToInput, toSatang } from '../../lib/money';

interface GoalSheetProps {
  open: boolean;
  goal: Satang;
  /** Which goal this edits. Saving 0 turns the goal off. */
  period?: 'daily' | 'monthly';
  onClose: () => void;
}

export function GoalSheet({ open, goal, period = 'daily', onClose }: GoalSheetProps) {
  const t = useT();
  const [value, setValue] = useState('');

  // Start from the current goal each time the sheet opens.
  useEffect(() => {
    if (open) setValue(goal > 0 ? satangToInput(goal) : '');
  }, [open, goal]);

  const save = async () => {
    await setSetting(period === 'monthly' ? 'monthlyGoal' : 'dailyGoal', toSatang(value));
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={t(period === 'monthly' ? 'monthlyGoalTitle' : 'goalTitle')}>
      <div className="px-2">
        {open && <AmountField value={value} onChange={setValue} onSubmit={save} colorClass="text-accent" autoFocus />}
        <button type="button" onClick={save} className="mt-3 w-full rounded-2xl bg-accent py-3.5 font-bold text-on-accent active:scale-[0.98]">
          {t('save')}
        </button>
      </div>
    </BottomSheet>
  );
}
