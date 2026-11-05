import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';

interface SwipeToDeleteProps {
  onTap: () => void;
  onDelete: () => void;
  label: string;
  children: ReactNode;
}

/** Past this fraction of the row width, releasing deletes. */
const DELETE_FRACTION = 0.35;
/** Movement before we decide whether the gesture is a horizontal swipe or a vertical scroll. */
const LOCK_PX = 8;

/**
 * Row that deletes on a left swipe (touch or mouse) and edits on tap.
 * Keyboard: Enter edits, Delete removes. Vertical scrolling stays native via touch-action: pan-y.
 */
export function SwipeToDelete({ onTap, onDelete, label, children }: SwipeToDeleteProps) {
  const [dx, setDx] = useState(0);
  const [animating, setAnimating] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ x: number; y: number; axis?: 'x' | 'y' }>(undefined);
  const swiped = useRef(false);

  const width = () => ref.current?.offsetWidth ?? 320;

  const remove = () => {
    setAnimating(true);
    setDx(-width());
    navigator.vibrate?.(15);
    setTimeout(onDelete, 180);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    gesture.current = { x: e.clientX, y: e.clientY };
    swiped.current = false;
    setAnimating(false);
  };

  const onPointerMove = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const mx = e.clientX - g.x;
    const my = e.clientY - g.y;
    if (!g.axis) {
      if (Math.abs(mx) < LOCK_PX && Math.abs(my) < LOCK_PX) return;
      g.axis = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
      if (g.axis === 'x') e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (g.axis === 'x') {
      swiped.current = true;
      setDx(Math.min(0, mx));
    }
  };

  const onPointerEnd = () => {
    const g = gesture.current;
    gesture.current = undefined;
    if (g?.axis !== 'x') return;
    if (-dx > width() * DELETE_FRACTION) remove();
    else {
      setAnimating(true);
      setDx(0);
    }
  };

  const progress = Math.min(1, -dx / (width() * DELETE_FRACTION));

  return (
    <div ref={ref} className="relative overflow-hidden">
      <div
        className="absolute inset-0 flex items-center justify-end bg-expense pr-5 text-white"
        style={{ opacity: dx < 0 ? 1 : 0 }}
        aria-hidden
      >
        <Trash2 size={22} style={{ transform: `scale(${0.7 + progress * 0.4})` }} />
      </div>
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClick={() => !swiped.current && onTap()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onTap();
          else if (e.key === 'Delete') remove();
        }}
        className={`relative cursor-pointer touch-pan-y bg-surface outline-none select-none focus-visible:bg-surface-2 ${animating ? 'transition-transform duration-200 ease-out' : ''}`}
        style={{ transform: `translateX(${dx}px)` }}
      >
        {children}
      </div>
    </div>
  );
}
