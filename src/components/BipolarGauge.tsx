import type { ReactNode } from 'react';

interface BipolarGaugeProps {
  /** −1 … 1; 0 = break-even at the top centre. Pass an already-animated value for smooth motion. */
  value: number;
  leftLabel: string;
  rightLabel: string;
  ariaLabel: string;
  children?: ReactNode;
}

const W = 312;
const STROKE = 18;
const R = (W - STROKE) / 2 - 6;
const CX = W / 2;
const CY = R + STROKE / 2 + 6;
const H = CY + 10;

/** Point on the arc; angle in degrees, 180 = left end, 90 = top, 0 = right end. */
const pt = (deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: CX + R * Math.cos(a), y: CY - R * Math.sin(a) };
};

/**
 * Semicircular bipolar gauge. A loss fills leftward from the top in the expense colour; profit fills
 * rightward toward the goal in the income colour, so the colour flips exactly at break-even. Depth
 * comes from the lighter track surface, not from shadows.
 */
export function BipolarGauge({ value, leftLabel, rightLabel, ariaLabel, children }: BipolarGaugeProps) {
  const v = Math.max(-1, Math.min(1, value));
  const end = pt(90 - v * 90);
  const top = pt(90);
  const left = pt(180);
  const right = pt(0);
  const color = v < 0 ? 'var(--expense)' : 'var(--income)';
  const filled = Math.abs(v) > 0.002;

  return (
    <div className="relative mx-auto" style={{ width: W, maxWidth: '100%' }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={ariaLabel}>
        {/* Track */}
        <path
          d={`M ${left.x} ${left.y} A ${R} ${R} 0 0 1 ${right.x} ${right.y}`}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={STROKE}
          strokeLinecap="round"
        />
        {/* Fill from break-even to the current value (≤ 90° either way, so never a large arc) */}
        {filled && (
          <path
            d={`M ${top.x} ${top.y} A ${R} ${R} 0 0 ${v > 0 ? 1 : 0} ${end.x} ${end.y}`}
            fill="none"
            stroke={color}
            strokeWidth={STROKE}
            strokeLinecap="round"
          />
        )}
        {/* Break-even tick */}
        <line x1={CX} y1={top.y - STROKE / 2 - 5} x2={CX} y2={top.y + STROKE / 2 + 5} stroke="var(--muted)" strokeWidth={2} strokeLinecap="round" />
        {/* Value marker with a surface ring so it separates from the fill */}
        <circle cx={end.x} cy={end.y} r={STROKE / 2 + 3} fill={filled ? color : 'var(--muted)'} stroke="var(--bg)" strokeWidth={3} />
      </svg>

      <div className="mt-1 flex justify-between px-1 text-xs font-semibold text-muted tabular-nums">
        <span>{leftLabel}</span>
        <span>{rightLabel}</span>
      </div>

      {/* Readout sits inside the arc */}
      <div className="absolute inset-x-0 top-[34%] flex flex-col items-center text-center">{children}</div>
    </div>
  );
}
