import { useState } from 'react';
import { CalendarDays, CalendarRange, Flag, Sun } from 'lucide-react';
import { useMonthlyGoalRow } from '../../db/monthlyGoals';
import { useDayStart } from '../../db/queries';
import { useSettings } from '../../db/settings';
import { useTimedGoal } from '../../db/timedGoals';
import { useT } from '../../i18n';
import { formatBaht } from '../../lib/money';
import { GoalSheet } from '../home/GoalSheet';
import { Group, Row } from './SettingsRows';

type Sheet = 'goal' | 'weeklyGoal' | 'monthlyGoal' | 'timedGoal';

/** Settings → เป้าหมาย, in the same order and with the same icons as the goals on Home. */
export function GoalSettings() {
  const t = useT();
  const settings = useSettings();
  const dayStart = useDayStart();
  const monthlyRow = useMonthlyGoalRow(dayStart);
  const monthlyGoal = monthlyRow?.targetAmount ?? 0;
  const weeklyGoal = useTimedGoal('weekly', dayStart);
  const timedGoal = useTimedGoal('custom', dayStart);
  const [sheet, setSheet] = useState<Sheet>();
  const close = () => setSheet(undefined);

  return (
    <>
      <Group>
        <Row
          icon={Sun}
          label={t('dailyGoal')}
          value={settings.dailyGoal ? formatBaht(settings.dailyGoal) : '—'}
          onClick={() => setSheet('goal')}
        />
        <Row
          icon={CalendarDays}
          label={t('weeklyGoal')}
          value={weeklyGoal?.targetAmount ? formatBaht(weeklyGoal.targetAmount) : '—'}
          onClick={() => setSheet('weeklyGoal')}
        />
        <Row
          icon={CalendarRange}
          label={t('monthlyGoal')}
          value={monthlyGoal ? formatBaht(monthlyGoal) : '—'}
          onClick={() => setSheet('monthlyGoal')}
        />
        <Row
          icon={Flag}
          label={t('timedGoal')}
          value={timedGoal?.targetAmount ? formatBaht(timedGoal.targetAmount) : '—'}
          onClick={() => setSheet('timedGoal')}
        />
      </Group>
      <GoalSheet open={sheet === 'goal'} goal={settings.dailyGoal} onClose={close} />
      <GoalSheet open={sheet === 'monthlyGoal'} goal={monthlyGoal} period="monthly" resetAt={monthlyRow?.resetAt} onClose={close} />
      <GoalSheet open={sheet === 'weeklyGoal'} goal={weeklyGoal?.targetAmount ?? 0} period="weekly" resetAt={weeklyGoal?.resetAt} onClose={close} />
      <GoalSheet
        open={sheet === 'timedGoal'}
        goal={timedGoal?.targetAmount ?? 0}
        period="timed"
        startDate={timedGoal?.startDate}
        endDate={timedGoal?.endDate}
        onClose={close}
      />
    </>
  );
}
