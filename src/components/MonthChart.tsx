import { useState } from 'react';
import type { Satang } from '../db/types';
import { useT } from '../i18n';
import { monthLabel } from '../i18n/labels';
import type { MonthPoint } from '../lib/accountTrend';
import { compactBaht } from '../lib/historyFilter';
import { formatBaht } from '../lib/money';

const W = 320;
const H = 96;
const PAD = 8;

interface MonthChartProps {
  title: string;
  points: MonthPoint[];
  /** Bars for an amount per month, a line for a balance that carries on. */
  kind: 'bars' | 'line';
  /** Text colour class for the marks. */
  color: string;
  /** Keeps zero in view on a line, where above or below it matters (profit or loss). */
  zero?: boolean;
  /** Goal or limit of each month (same order as `points`), drawn as a dashed line. */
  targets?: (Satang | undefined)[];
  targetLabel?: string;
}

/** One value per month. Tap a month to read its exact amount at the top; the latest shows first. */
export function MonthChart({ title, points, kind, color, zero = kind === 'bars', targets, targetLabel }: MonthChartProps) {
  const t = useT();
  const [picked, setPicked] = useState<number>();
  const shown = points.find((p) => p.month === picked) ?? points.at(-1);
  if (!shown) return null;

  // Bars stand on zero so their heights compare. A balance line zooms to its own range: around a large debt,
  // keeping zero in view would flatten every change.
  const values = [...points.map((p) => p.value), ...(targets ?? []).filter((v) => v !== undefined), ...(zero ? [0] : [])];
  const max = Math.max(...values);
  const min = Math.min(...values);
  const shownTarget = targets?.[points.indexOf(shown)];
  // Twelve amounts don't fit side by side; tapping a month still shows its amount at the top.
  const crowded = points.length > 6;
  const y = (v: Satang) => PAD + ((max - v) / (max - min || 1)) * (H - 2 * PAD);
  const slot = W / points.length;
  const x = (i: number) => slot * (i + 0.5);
  const bar = Math.min(24, slot * 0.5);

  return (
    <section className="mt-3 rounded-2xl bg-surface px-3 pt-3 pb-1">
      <div className="flex items-baseline justify-between gap-3 px-1" aria-live="polite">
        <h2 className="truncate text-sm font-semibold text-muted">{title} · {monthLabel(t, shown.month)}</h2>
        <span className="shrink-0 font-bold tabular-nums">{formatBaht(shown.value)}</span>
      </div>
      {targets?.some((v) => v !== undefined) && (
        <div className="flex items-center justify-end gap-1.5 px-1 text-xs text-muted tabular-nums">
          <span className="w-4 border-t-2 border-dashed border-text/60" aria-hidden />
          {targetLabel} {shownTarget === undefined ? '—' : formatBaht(shownTarget)}
        </div>
      )}
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className={`block w-full ${color}`} aria-hidden>
          {min <= 0 && max >= 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="stroke-surface-3" strokeWidth={1} />}
          {kind === 'line' && (
            <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          )}
          {points.map((p, i) => kind === 'line' ? (
            <circle key={p.month} cx={x(i)} cy={y(p.value)} r={p === shown ? 6 : 4} fill="currentColor" className="stroke-surface" strokeWidth={2} />
          ) : p.value > 0 && (
            <path
              key={p.month}
              d={barPath(x(i) - bar / 2, y(p.value), bar, y(0) - y(p.value))}
              fill="currentColor"
              opacity={p === shown ? 1 : 0.5}
            />
          ))}
          {targets?.map((v, i) => v !== undefined && points[i] && (
            <line key={points[i].month} x1={slot * i} x2={slot * (i + 1)} y1={y(v)} y2={y(v)} className="stroke-text/60" strokeWidth={1.5} strokeDasharray="5 4" />
          ))}
        </svg>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
          {points.map((p) => (
            <button
              key={p.month}
              type="button"
              onClick={() => setPicked(p.month)}
              aria-pressed={p === shown}
              aria-label={`${monthLabel(t, p.month)} ${formatBaht(p.value)}`}
              // The hit area reaches up over the marks.
              className={`relative min-h-11 rounded-lg py-1 text-center tabular-nums ${crowded ? 'text-[10px]' : 'text-xs'} before:absolute before:inset-x-0 before:bottom-full before:h-24 ${p === shown ? 'font-semibold text-text' : 'text-muted'}`}
            >
              <span className="block">{new Intl.DateTimeFormat(t.locale, { month: 'short' }).format(p.month)}</span>
              {!crowded && <span className="block truncate">{p.value < 0 ? '−' : ''}{compactBaht(p.value)}</span>}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A bar standing on the zero line, rounded only at its top. */
function barPath(left: number, top: number, width: number, height: number): string {
  const r = Math.min(4, height, width / 2);
  return `M${left},${top + height}v${r - height}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}v${height - r}z`;
}
