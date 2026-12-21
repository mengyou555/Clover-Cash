import { ChevronRight, CircleCheck, TrendingDown, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useLookups } from '../db/queries';
import { useT, type MessageKey } from '../i18n';
import { categoryLabel } from '../lib/categories';
import type { LimitLevel, LimitStatus } from '../lib/limits';
import { formatBaht } from '../lib/money';
import { ItemAvatar } from './Icon';

/** Each level has its own icon and wording, so colour is never the only signal. */
const LEVEL: Record<LimitLevel, { text: string; bar: string; icon: LucideIcon; label: MessageKey }> = {
  ok: { text: 'text-goal-on-track', bar: 'bg-goal-on-track', icon: CircleCheck, label: 'limitOk' },
  near: { text: 'text-goal-behind', bar: 'bg-goal-behind', icon: TriangleAlert, label: 'limitNear' },
  over: { text: 'text-goal-negative', bar: 'bg-goal-negative', icon: TrendingDown, label: 'limitOver' },
};

/** A limit that is nearly used up or passed, on one line for Home. */
export function LimitAlert({ status, onClick }: { status: LimitStatus; onClick: () => void }) {
  const t = useT();
  const { categories } = useLookups();
  const { category, left, percent, level } = status;
  const s = LEVEL[level];
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center gap-2 text-left text-sm whitespace-nowrap tabular-nums">
      <TriangleAlert size={16} aria-hidden className={`shrink-0 ${s.text}`} />
      <span className="min-w-0 flex-1 truncate font-semibold">{categoryLabel(category, categories, t.display)}</span>
      <span className={`shrink-0 font-bold ${s.text}`}>
        {level === 'over' ? t('limitOverBy', { amount: formatBaht(-left) }) : t('limitUsed', { percent, amount: formatBaht(left) })}
      </span>
      <ChevronRight size={16} aria-hidden className="shrink-0 text-muted" />
    </button>
  );
}

/** One category's spending limit this month, in full (Settings). */
export function LimitRow({ status, onClick }: { status: LimitStatus; onClick: () => void }) {
  const t = useT();
  const { categories } = useLookups();
  const { category, limit, spent, left, perDay, percent, progress, level } = status;
  const s = LEVEL[level];
  const StatusIcon = s.icon;
  const name = categoryLabel(category, categories, t.display);
  const amounts = `${formatBaht(spent)} / ${formatBaht(limit)}`;
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 py-2.5 text-left">
      <ItemAvatar icon={category.icon} color={category.color} size={36} />
      <span className="min-w-0 flex-1">
        <span className="mb-1 flex items-center gap-2 text-sm whitespace-nowrap tabular-nums">
          <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
          <span className="shrink-0 text-muted">
            <span className={`font-bold ${level === 'over' ? s.text : 'text-text'}`}>{formatBaht(spent)}</span> / {formatBaht(limit)}
          </span>
          <span className={`min-w-10 shrink-0 text-right font-bold ${s.text}`}>{percent}%</span>
        </span>
        <span
          role="progressbar"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.floor(progress * 100)}
          aria-valuetext={`${amounts} · ${t(s.label)}`}
          className="block h-1.5 overflow-hidden rounded-full bg-surface-3"
        >
          <span className={`block h-full rounded-full transition-[width] duration-700 ease-out ${s.bar}`} style={{ width: `${progress * 100}%` }} />
        </span>
        <span className="mt-1 flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted tabular-nums">
          <span className="flex items-center gap-1">
            <StatusIcon size={13} aria-hidden className={`shrink-0 ${s.text}`} />
            <span className={`font-semibold ${s.text}`}>{t(s.label)}</span>
            <span>· {level === 'over' ? t('limitOverBy', { amount: formatBaht(-left) }) : t('limitLeft', { amount: formatBaht(left) })}</span>
          </span>
          {perDay > 0 && <span className="font-semibold text-text">{t('limitPerDay', { amount: formatBaht(perDay) })}</span>}
        </span>
      </span>
    </button>
  );
}
