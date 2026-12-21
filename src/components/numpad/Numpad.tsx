import { useEffect, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { applyKey, keyFromKeyboard, type NumpadKey } from './amountInput';

interface NumpadProps {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  /** Disables Save (e.g. amount is zero or no category picked). */
  canSave: boolean;
  saveLabel?: string;
  /** Turn off physical-keyboard handling, e.g. while a sheet is open. */
  keyboardEnabled?: boolean;
  /** Hides the keys and leaves only Save. A physical keyboard still types. */
  collapsed?: boolean;
}

const tap = () => navigator.vibrate?.(8);

/** True when typing should go to a text field (e.g. the note) instead of the numpad. */
function isTextTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

export function Numpad({ value, onChange, onSave, canSave, saveLabel, keyboardEnabled = true, collapsed = false }: NumpadProps) {
  const t = useT();
  // Keep the latest props in a ref so the window listener is attached once.
  const latest = useRef({ value, onChange, onSave, canSave });
  latest.current = { value, onChange, onSave, canSave };

  useEffect(() => {
    if (!keyboardEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextTarget(e.target)) return;
      const k = keyFromKeyboard(e.key);
      if (!k) return;
      e.preventDefault();
      const { value, onChange, onSave, canSave } = latest.current;
      if (k === 'save') {
        if (canSave) onSave();
      } else {
        onChange(applyKey(value, k));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyboardEnabled]);

  const press = (k: NumpadKey) => {
    tap();
    onChange(applyKey(value, k));
  };

  const key = (k: NumpadKey, label: ReactNode = k, extra = '') => (
    <button
      type="button"
      onClick={() => press(k)}
      className={`numpad-key ${extra}`}
      aria-label={k === 'backspace' ? t('backspace') : k === 'clear' ? t('clear') : undefined}
    >
      {label}
    </button>
  );

  const saveButton = (layout: string) => (
    <button
      type="button"
      disabled={!canSave}
      onClick={() => {
        tap();
        onSave();
      }}
      className={`rounded-2xl bg-accent text-xl font-bold text-on-accent transition active:scale-95 disabled:opacity-30 ${layout}`}
    >
      {saveLabel ?? t('save')}
    </button>
  );

  if (collapsed) return <div className="px-4 py-2 select-none">{saveButton('w-full py-3')}</div>;

  return (
    <div className="grid h-full grid-cols-4 grid-rows-4 gap-2 p-2 select-none">
      {key('7')}{key('8')}{key('9')}
      {key('backspace', <BackspaceIcon />, 'text-muted')}
      {key('4')}{key('5')}{key('6')}
      {key('clear', 'C', 'text-muted')}
      {key('1')}{key('2')}{key('3')}
      {saveButton('row-span-2')}
      {key('0')}{key('00')}{key('.')}
    </div>
  );
}

function BackspaceIcon() {
  return (
    <svg viewBox="0 0 24 24" className="mx-auto h-7 w-7" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
      <line x1="18" y1="9" x2="12" y2="15" />
      <line x1="12" y1="9" x2="18" y2="15" />
    </svg>
  );
}
