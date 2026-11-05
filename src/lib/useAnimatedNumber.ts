import { useEffect, useRef, useState } from 'react';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Eases a displayed integer toward `target` (ease-out cubic). The animation is decoration only:
 * the exact target is always shown in the end, even if animation frames stall (app backgrounded,
 * hidden window, power saving), because a finance screen must never rest on a wrong number.
 */
export function useAnimatedNumber(target: number, durationMs = 700): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = from.current;
    const settle = () => {
      from.current = target;
      setShown(target);
    };
    if (start === target || reducedMotion() || document.hidden) {
      settle();
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / durationMs);
      if (p >= 1) return settle();
      const value = Math.round(start + (target - start) * (1 - (1 - p) ** 3));
      from.current = value;
      setShown(value);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Safety net: land on the exact value even if requestAnimationFrame never comes back.
    const fallback = setTimeout(() => {
      cancelAnimationFrame(raf);
      settle();
    }, durationMs + 100);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(fallback);
    };
  }, [target, durationMs]);

  return shown;
}
