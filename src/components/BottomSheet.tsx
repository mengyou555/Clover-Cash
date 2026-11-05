import { useEffect, useRef, type ReactNode } from 'react';
import { pushBack } from '../lib/backStack';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Actions pinned below the scroll area, so they never scroll under the system nav bar. */
  footer?: ReactNode;
}

/** Slide-up sheet. Closes on backdrop tap or Esc. Kept mounted so open/close can animate. */
export function BottomSheet({ open, onClose, title, children, footer }: BottomSheetProps) {
  const panel = useRef<HTMLDivElement>(null);
  // Android Back closes this sheet first.
  useEffect(() => (open ? pushBack(onClose) : undefined), [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Capture phase + stop: Esc closes the sheet instead of reaching the numpad's "clear".
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  // A closed sheet stays mounted (so it can animate) but must not hold focus: Android WebView
  // scrolls a focused element into view, which pushed the page down to reveal a hidden button.
  useEffect(() => {
    if (open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && panel.current?.contains(active)) active.blur();
  }, [open]);

  return (
    // `inert` when closed: nothing inside can be focused, tabbed to, or read by screen readers.
    <div ref={panel} className={`fixed inset-0 z-40 ${open ? '' : 'pointer-events-none'}`} inert={!open}>
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/60 transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0'}`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        // The safe-area padding sits on the panel, outside the scroll area: inside it, the padding was only
        // reached by scrolling to the end, so a tall sheet's last row hid under the Android nav bar.
        // Capacitor injects --safe-area-inset-bottom for WebViews whose env() reports 0.
        className={`absolute inset-x-0 bottom-0 mx-auto flex max-h-[calc(var(--app-h)*0.85)] max-w-md flex-col rounded-t-3xl bg-surface pb-[max(env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px))] transition-transform duration-250 ease-out ${open ? 'translate-y-0' : 'translate-y-full'}`}
      >
        <div className="shrink-0 pt-3 pb-2">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-surface-2" />
          <h2 className="mt-3 px-5 text-lg font-semibold">{title}</h2>
        </div>
        <div className={`min-h-0 overflow-y-auto px-3 ${footer ? 'pb-3' : 'pb-5'}`}>{children}</div>
        {footer && <div className="shrink-0 px-5 pt-2 pb-4">{footer}</div>}
      </div>
    </div>
  );
}
