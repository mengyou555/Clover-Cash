import { useEffect, useRef } from 'react';
import { useT } from '../../i18n';
import { FIT_INPUT, fitText } from '../../lib/fit';
import { groupDigits } from '../../lib/money';
import { sanitizeAmount } from './amountInput';

interface AmountFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Enter on the keyboard. */
  onSubmit?: () => void;
  /** Text colour class for the amount (income green, expense red…). */
  colorClass?: string;
  /** Focus (and open the phone's number keyboard) when shown. */
  autoFocus?: boolean;
}

/** The big amount, typed with the phone's own number keyboard (inputMode="decimal"). */
export function AmountField({ value, onChange, onSubmit, colorClass = '', autoFocus }: AmountFieldProps) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!autoFocus) return;
    // After the open animation, so the keyboard doesn't fight the slide-in.
    const id = setTimeout(() => ref.current?.focus({ preventScroll: true }), 250);
    return () => clearTimeout(id);
  }, [autoFocus]);
  const shown = groupDigits(value);
  return (
    <label className={`flex items-baseline justify-end py-2 font-bold whitespace-nowrap tabular-nums ${fitText(shown, FIT_INPUT, 'text-3xl')} ${colorClass}`}>
      <span className="mr-1 text-3xl font-semibold opacity-70">฿</span>
      <input
        ref={ref}
        value={value ? shown : ''}
        onChange={(e) => onChange(sanitizeAmount(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onSubmit?.();
          }
        }}
        inputMode="decimal"
        enterKeyHint="done"
        autoComplete="off"
        placeholder="0"
        aria-label={t('amount')}
        className="w-full min-w-0 bg-transparent text-right outline-none placeholder:text-current placeholder:opacity-40"
      />
    </label>
  );
}
