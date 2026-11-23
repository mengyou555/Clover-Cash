import type { KeyboardEvent, PointerEvent } from 'react';
import { pieSlicePath } from '../lib/pieChart';

export interface PieDatum {
  id: string;
  value: number;
  color: string;
  name: string;
  percentage: string;
  label: string;
}

interface PieChartProps {
  data: PieDatum[];
  activeId?: string;
  onHover: (id: string | undefined) => void;
  onSelect: (id: string) => void;
}

const WIDTH = 360;
const HEIGHT = 280;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const RADIUS = 64;

interface PositionedLabel {
  id: string;
  side: 'left' | 'right';
  angle: number;
  y: number;
}

function distributeLabels(labels: PositionedLabel[]) {
  const minY = 22;
  const maxY = HEIGHT - 22;
  const gap = 42;
  const sorted = [...labels].sort((a, b) => a.y - b.y);
  sorted.forEach((label, index) => {
    label.y = Math.max(Math.min(label.y, maxY), index === 0 ? minY : sorted[index - 1].y + gap);
  });
  if (sorted.length && sorted[sorted.length - 1].y > maxY) {
    sorted[sorted.length - 1].y = maxY;
    for (let index = sorted.length - 2; index >= 0; index--) {
      sorted[index].y = Math.min(sorted[index].y, sorted[index + 1].y - gap);
    }
  }
  return sorted;
}

function selectOnKeyDown(event: KeyboardEvent<SVGElement>, id: string, onSelect: (id: string) => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    onSelect(id);
  }
}

/** Small pie with callouts; the list below provides exact values and remains easy to scan. */
export function PieChart({ data, activeId, onHover, onSelect }: PieChartProps) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  let angle = -90;
  const slices = data.map((item) => {
    const sweep = total ? item.value / total * 360 : 0;
    const startAngle = angle;
    const midAngle = startAngle + sweep / 2;
    angle += sweep;
    const radians = midAngle * Math.PI / 180;
    return {
      item,
      startAngle,
      sweep,
      midAngle,
      side: Math.cos(radians) < 0 ? 'left' as const : 'right' as const,
      y: CENTER_Y + Math.sin(radians) * (RADIUS + 28),
    };
  });
  const labels = (['left', 'right'] as const).flatMap((side) =>
    distributeLabels(slices.filter((slice) => slice.side === side).map((slice) => ({
      id: slice.item.id,
      side,
      angle: slice.midAngle,
      y: slice.y,
    }))),
  );
  const labelPositions = new Map(labels.map((label) => [label.id, label]));

  const handlePointerLeave = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'mouse') onHover(undefined);
  };

  return (
    <div className="relative mx-auto w-full max-w-[360px]" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
      <svg
        width={WIDTH}
        height={HEIGHT}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="absolute inset-0 h-full w-full"
        role="group"
        aria-label={data.map((item) => `${item.label} ${item.percentage}`).join(', ')}
        onPointerLeave={handlePointerLeave}
      >
        {slices.map(({ item, midAngle, side }) => {
          const label = labelPositions.get(item.id);
          const pointOnRadius = (radius: number) => {
            const radians = midAngle * Math.PI / 180;
            return {
              x: CENTER_X + Math.cos(radians) * radius,
              y: CENTER_Y + Math.sin(radians) * radius,
            };
          };
          const start = pointOnRadius(RADIUS);
          const bend = pointOnRadius(RADIUS + 12);
          const labelX = side === 'left' ? 110 : WIDTH - 110;
          const line = label
            ? `M ${start.x} ${start.y} L ${bend.x} ${bend.y} L ${labelX} ${label.y}`
            : '';

          return (
            <path
              key={`${item.id}-leader`}
              d={line}
              fill="none"
              stroke={item.color}
              strokeWidth="1.25"
              strokeLinecap="round"
              aria-hidden="true"
            />
          );
        })}
        {total === 0 ? (
          <circle cx={CENTER_X} cy={CENTER_Y} r={RADIUS} fill="var(--surface-2)" />
        ) : slices.map(({ item, startAngle, sweep }) => {
          const active = activeId === item.id;
          const commonProps = {
            fill: item.color,
            stroke: 'var(--surface)',
            strokeWidth: active ? 3 : 1,
            className: 'cursor-pointer transition-[stroke-width] duration-150 focus:outline-none focus-visible:stroke-text',
            tabIndex: 0,
            role: 'button' as const,
            'aria-label': item.label,
            'aria-pressed': active,
            onPointerEnter: (event: PointerEvent<SVGElement>) => {
              if (event.pointerType === 'mouse') onHover(item.id);
            },
            onClick: () => onSelect(item.id),
            onKeyDown: (event: KeyboardEvent<SVGElement>) => selectOnKeyDown(event, item.id, onSelect),
          };

          return sweep >= 359.999 ? (
            <circle key={item.id} cx={CENTER_X} cy={CENTER_Y} r={RADIUS} {...commonProps}>
              <title>{item.label}</title>
            </circle>
          ) : (
            <path
              key={item.id}
              d={pieSlicePath(startAngle, startAngle + sweep, RADIUS, CENTER_X, CENTER_Y)}
              strokeLinejoin="round"
              {...commonProps}
            >
              <title>{item.label}</title>
            </path>
          );
        })}
        {labels.map((label) => {
          const item = data.find((datum) => datum.id === label.id);
          if (!item) return null;
          return (
            <path
              key={`${item.id}-leader-end`}
              d={`M ${label.side === 'left' ? 110 : WIDTH - 110} ${label.y} h ${label.side === 'left' ? -7 : 7}`}
              fill="none"
              stroke={item.color}
              strokeWidth="1.25"
              strokeLinecap="round"
              aria-hidden="true"
            />
          );
        })}
      </svg>
      {labels.map((label) => {
        const item = data.find((datum) => datum.id === label.id);
        if (!item) return null;
        return (
          <div
            key={item.id}
            className={`pointer-events-none absolute w-[29%] -translate-y-1/2 ${label.side === 'left' ? 'left-0 text-left' : 'right-0 text-left'}`}
            style={{ top: `${label.y / HEIGHT * 100}%` }}
            aria-hidden="true"
          >
            <div className="truncate text-[11px] font-semibold leading-4">{item.name}</div>
            <div className="text-[11px] leading-4 text-muted">{item.percentage}</div>
          </div>
        );
      })}
    </div>
  );
}
