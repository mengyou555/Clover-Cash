import { useT } from '../../i18n';
import { sortGoals, type Goal } from '../../lib/goals';
import { GoalRow } from './GoalRow';

interface GoalCardProps {
  goals: readonly Goal[];
  /** Defaults to the current time; fixed in the prototype. */
  now?: number;
}

/** The longer goals in one card: week → month → deadline. Today's goal is on TodayCard. Renders nothing when none is set. */
export function GoalCard({ goals, now }: GoalCardProps) {
  const t = useT();
  const rows = sortGoals(goals).filter((g) => g.kind !== 'daily');
  if (rows.length === 0) return null;
  return (
    <section aria-label={t('goals')} className="rounded-3xl bg-surface px-4 py-1">
      <ul className="divide-y divide-surface-2">
        {rows.map((g) => <GoalRow key={g.kind} goal={g} now={now} />)}
      </ul>
    </section>
  );
}
