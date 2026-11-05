import type { ReactNode } from 'react';

export interface DonutDatum {
  id: string;
  value: number;
  color: string;
  label: string;
}

interface DonutChartProps {
  data: DonutDatum[];
  activeId?: string;
  /** Hover (mouse) preview. */
  onHover: (id: string | undefined) => void;
  /** Tap/click toggles a sticky selection. */
  onSelect: (id: string) => void;
  center: ReactNode;
  size?: number;
  thickness?: number;
}

/** Surface-coloured gap between segments, in px along the ring. */
const GAP = 2;

/**
 * Plain-SVG donut. Each segment is a dashed circle stroke, so there is no path maths and lengths
 * animate smoothly. Inactive segments dim while one is active; the list under the chart is the
 * accessible (and colour-independent) reading of the same numbers.
 */
export function DonutChart({ data, activeId, onHover, onSelect, center, size = 232, thickness = 30 }: DonutChartProps) {
  const r = (size - thickness) / 2 - 4; // leave room for the active segment to grow
  const c = 2 * Math.PI * r;
  const total = data.reduce((a, d) => a + d.value, 0);
  const gap = data.length > 1 ? GAP : 0;

  let offset = 0;
  const segments = data.map((d) => {
    const len = total ? (d.value / total) * c : 0;
    const seg = { ...d, dash: Math.max(len - gap, 0.5), offset };
    offset += len;
    return seg;
  });

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={data.map((d) => d.label).join(', ')}
        onPointerLeave={(e) => e.pointerType === 'mouse' && onHover(undefined)}
      >
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
          {segments.map((s) => {
            const dim = activeId !== undefined && activeId !== s.id;
            const active = activeId === s.id;
            return (
              <g key={s.id}>
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={active ? thickness + 8 : thickness}
                  strokeDasharray={`${s.dash} ${c - s.dash}`}
                  strokeDashoffset={-s.offset}
                  opacity={dim ? 0.3 : 1}
                  className="transition-all duration-300 ease-out"
                  pointerEvents="none"
                />
                {/* Larger invisible hit target than the visible mark. */}
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={thickness + 16}
                  strokeDasharray={`${s.dash} ${c - s.dash}`}
                  strokeDashoffset={-s.offset}
                  className="cursor-pointer"
                  onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(s.id)}
                  onClick={() => onSelect(s.id)}
                >
                  <title>{s.label}</title>
                </circle>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
        {center}
      </div>
    </div>
  );
}
