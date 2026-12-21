import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronRight, HandCoins, RefreshCw } from 'lucide-react';
import { TransactionRow } from '../../components/TransactionRow';
import type { Account, Category, Tag, Transaction } from '../../db/types';
import { useT } from '../../i18n';
import { pushBack } from '../../lib/backStack';

/** Collapsed height: drag handle + header + about two rows. */
export const RECENT_PEEK = 184;
/** A drag farther than this snaps the sheet open or closed. */
const SNAP = 48;

interface RecentSheetProps {
  txs: Transaction[] | undefined;
  categories: Map<string, Category>;
  accounts: Map<string, Account>;
  tags: Map<string, Tag>;
  onSeeAll: () => void;
  onRefresh?: () => Promise<void>;
  onEdit: (tx: Transaction) => void;
  onQuickAdd: () => void;
}

/**
 * Recent transactions as a pull-up sheet pinned to the bottom of Home. Collapsed it peeks the latest
 * entries so the gauge stays the focus; drag or tap the handle to expand. Back/Esc/backdrop collapse it.
 */
export function RecentSheet({ txs, categories, accounts, tags, onSeeAll, onRefresh, onEdit, onQuickAdd }: RecentSheetProps) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** Pixel offset while a drag is in progress (null = at rest). */
  const [drag, setDrag] = useState<number | null>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLDivElement>(null);
  const gesture = useRef({ y: 0, height: 0, moved: false });
  /** Set right after a drag so the lifted finger doesn't also "tap" the row under it. */
  const justDragged = useRef(false);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;

  useEffect(() => (expanded ? pushBack(() => setExpanded(false)) : undefined), [expanded]);

  useEffect(() => {
    if (!expanded) {
      list.current?.scrollTo({ top: 0 });
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [expanded]);

  /**
   * Touch: the sheet follows the finger from anywhere on it, and on release goes the way the finger
   * was last moving (up = open, down = close); a slow release settles at whichever side is nearer.
   * Expanded, the list scrolls normally and only a downward pull from its top drags the sheet.
   * Native listeners, because React's touchmove is passive and can't stop the page from scrolling.
   */
  useEffect(() => {
    const el = sheet.current;
    if (!el) return;
    let startY = 0;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0; // px/ms, negative = moving up
    let mode: 'idle' | 'pending' | 'drag' | 'scroll' = 'idle';

    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startY = lastY = e.touches[0].clientY;
      lastT = e.timeStamp;
      velocity = 0;
      mode = 'pending';
      gesture.current = { y: startY, height: el.offsetHeight, moved: false };
    };
    const move = (e: TouchEvent) => {
      if (mode === 'idle' || mode === 'scroll') return;
      const y = e.touches[0].clientY;
      const dy = y - startY;
      if (mode === 'pending') {
        if (Math.abs(dy) < 6) return;
        const inHeader = header.current?.contains(e.target as Node);
        const atTop = (list.current?.scrollTop ?? 0) <= 0;
        mode = !expandedRef.current || inHeader || (atTop && dy > 0) ? 'drag' : 'scroll';
        if (mode === 'scroll') return;
        gesture.current.moved = true;
      }
      e.preventDefault();
      const dt = e.timeStamp - lastT;
      if (dt > 0) velocity = 0.6 * ((y - lastY) / dt) + 0.4 * velocity;
      lastY = y;
      lastT = e.timeStamp;
      setDrag(dy);
    };
    const end = () => {
      if (mode === 'drag') {
        const dy = lastY - startY;
        const travel = Math.max(1, gesture.current.height - RECENT_PEEK);
        if (Math.abs(velocity) > 0.15) setExpanded(velocity < 0);
        else setExpanded(expandedRef.current ? dy < travel / 2 : -dy > travel / 2);
        setDrag(null);
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false), 350);
      }
      mode = 'idle';
    };

    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, []);

  /** Mouse (desktop/web): drag the header. Touch is handled above. */
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 || e.pointerType !== 'mouse') return;
    gesture.current = { y: e.clientY, height: sheet.current?.offsetHeight ?? 0, moved: false };
    let dy = 0;
    const move = (ev: PointerEvent) => {
      dy = ev.clientY - gesture.current.y;
      if (Math.abs(dy) > 6) gesture.current.moved = true;
      if (gesture.current.moved) setDrag(dy);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag(null);
      if (!gesture.current.moved) return; // a tap: the toggle button's onClick handles it
      if (dy < -SNAP) setExpanded(true);
      else if (dy > SNAP) setExpanded(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const collapsedOffset = Math.max(0, gesture.current.height - RECENT_PEEK);
  const transform =
    drag === null
      ? expanded ? 'translateY(0)' : `translateY(calc(100% - ${RECENT_PEEK}px))`
      : `translateY(${Math.min(collapsedOffset, Math.max(0, (expanded ? 0 : collapsedOffset) + drag))}px)`;

  return (
    <>
      <div
        onClick={() => setExpanded(false)}
        className={`absolute inset-0 z-10 bg-black/40 transition-opacity duration-200 ${expanded ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
      />
      <section
        ref={sheet}
        aria-label={t('recent')}
        className={`absolute inset-x-0 top-16 bottom-0 z-20 flex flex-col rounded-t-3xl bg-surface shadow-[0_-6px_20px_rgba(0,0,0,0.10)] ${drag === null ? 'transition-transform duration-250 ease-out' : ''} ${expanded ? '' : 'touch-none'}`}
        style={{ transform }}
        onClickCapture={(e) => {
          if (!justDragged.current) return;
          e.stopPropagation();
          e.preventDefault();
        }}
      >
        <div ref={header} onPointerDown={onPointerDown} className="relative shrink-0 touch-none select-none">
          {/* Centred on the whole sheet, not just the title button beside "See all". */}
          <span className="pointer-events-none absolute top-2 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-surface-3" aria-hidden />
          <div className="flex items-center gap-2 px-4 pt-5.5">
            <button
              type="button"
              onClick={() => {
                if (!gesture.current.moved) setExpanded((x) => !x);
              }}
              aria-expanded={expanded}
              aria-label={expanded ? t('collapseRecent') : t('expandRecent')}
              className="flex min-w-0 flex-1 flex-col items-start pb-2"
            >
              <h2 className="font-semibold">{t('recent')}</h2>
            </button>
            {onRefresh && (
              // 44px target without making the header taller.
              <button
                type="button"
                disabled={refreshing}
                aria-busy={refreshing}
                aria-label={t('refreshNow')}
                onClick={async () => {
                  setRefreshing(true);
                  try {
                    await onRefresh();
                  } finally {
                    setRefreshing(false);
                  }
                }}
                className="-my-3 flex h-11 w-11 shrink-0 items-center justify-center self-start rounded-full text-accent active:bg-surface-2 disabled:opacity-60"
              >
                <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
              </button>
            )}
            {!!txs?.length && (
              <button type="button" onClick={onSeeAll} className="flex shrink-0 items-center self-start text-sm font-semibold text-accent">
                {t('seeAll')}
                <ChevronRight size={16} />
              </button>
            )}
          </div>
        </div>

        <div ref={list} className={`min-h-0 flex-1 px-4 ${expanded ? 'overflow-y-auto' : 'overflow-hidden'}`}>
          {txs?.length === 0 ? (
            <button type="button" onClick={onQuickAdd} className="flex w-full flex-col items-center gap-2 py-4 text-muted">
              <HandCoins size={32} strokeWidth={1.5} />
              {t('emptyStart')}
            </button>
          ) : (
            <div className="divide-y divide-surface-2 pb-4">
              {txs?.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onEdit(tx)}
                  aria-label={t('editEntry')}
                  className="-mx-2 block w-[calc(100%+1rem)] rounded-xl px-2 text-left transition active:bg-surface-2"
                >
                  <TransactionRow tx={tx} categories={categories} accounts={accounts} tags={tags} />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
