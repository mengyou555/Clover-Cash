import { useState } from 'react';
import { ArrowDown, Check, ChevronDown, ChevronRight, Lightbulb, Plus } from 'lucide-react';
import { useAdvice, useLookups } from '../../db/queries';
import { useT, type MessageKey } from '../../i18n';
import type { Advice, AdviceGroup } from '../../lib/advice';
import { categoryLabel } from '../../lib/categories';
import { formatBaht } from '../../lib/money';

const GROUPS = [
  { group: 'reduce', label: 'adviceReduce', icon: ArrowDown, color: 'text-expense' },
  { group: 'enough', label: 'adviceEnough', icon: Check, color: 'text-income' },
  { group: 'more', label: 'adviceMore', icon: Plus, color: 'text-accent' },
] as const satisfies readonly { group: AdviceGroup; label: MessageKey; icon: unknown; color: string }[];

const wholeBaht = (value: number) => formatBaht(Math.round(value / 100) * 100);

/** This month's advice: one line with the counts and the first point, unfolding into all of it. */
export function AdviceCard({ dayStart, onOpenCategory }: { dayStart: number; onOpenCategory: (categoryId: string) => void }) {
  const t = useT();
  const { categories } = useLookups();
  const advice = useAdvice(dayStart);
  const [open, setOpen] = useState(false);
  if (!advice?.length) return null;

  const nameOf = (a: Advice) => (a.categoryId ? categoryLabel(categories.get(a.categoryId), categories, t.display) : undefined);
  const textOf = (a: Advice) => t(`advice_${a.code}`, {
    // Averages and projections are estimates: whole baht.
    ...('amount' in a && { amount: 'usual' in a || a.code === 'limitPace' ? wholeBaht(a.amount) : formatBaht(a.amount) }),
    ...('usual' in a && { usual: wholeBaht(a.usual) }),
    ...('limit' in a && { limit: formatBaht(a.limit) }),
    ...('days' in a && { days: a.days }),
  });
  const counts = GROUPS.map((g) => ({ ...g, items: advice.filter((a) => a.group === g.group) })).filter((g) => g.items.length);

  return (
    <section className="mt-3 overflow-hidden rounded-2xl bg-surface">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2">
        <Lightbulb size={20} className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{t('advice')}</span>
          <span className="block truncate text-sm text-muted">{counts.map((g) => `${t(g.label)} ${g.items.length}`).join(' · ')}</span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="border-t border-surface-2 pb-2">
          {counts.map(({ group, label, icon: Icon, color, items }) => (
            <div key={group}>
              <h3 className={`flex items-center gap-1.5 px-4 pt-3 pb-1 text-sm font-bold ${color}`}><Icon size={16} aria-hidden />{t(label)}</h3>
              <ul>
                {items.map((a) => {
                  const name = nameOf(a);
                  const body = (
                    <span className="min-w-0 flex-1">
                      {name && <span className="block truncate font-semibold">{name}</span>}
                      <span className={`block text-sm ${name ? 'text-muted' : ''}`}>{textOf(a)}</span>
                    </span>
                  );
                  return (
                    <li key={`${a.code}-${a.categoryId ?? ''}`}>
                      {a.categoryId ? (
                        <button type="button" onClick={() => onOpenCategory(a.categoryId!)} className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left active:bg-surface-2">
                          {body}
                          <ChevronRight size={18} className="shrink-0 text-muted" />
                        </button>
                      ) : <div className="flex min-h-11 items-center px-4 py-2">{body}</div>}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="px-4 pt-2 pb-1 text-xs text-muted">{t('adviceBasis')}</p>
        </div>
      )}
    </section>
  );
}
