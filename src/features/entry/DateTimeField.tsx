import { useCallback, useState } from 'react';
import { CalendarClock, TriangleAlert } from 'lucide-react';
import { DateTimePickerSheet } from '../../components/DateTimePickerSheet';
import { useT } from '../../i18n';
import { formatDateTime } from '../../lib/datetime';

interface DateTimeFieldProps {
  value: number;
  onChange: (ms: number) => void;
  /** Read from a slip with low confidence: marked until the user picks a date. */
  flagged?: boolean;
}

/** One "DD/MM HH:mm" row (no year). Tapping anywhere on it opens the date/time picker sheet. */
export function DateTimeField({ value, onChange, flagged }: DateTimeFieldProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${t('dateTime')} ${formatDateTime(value)}${flagged ? ` · ${t('slipCheck')}` : ''}`}
        aria-haspopup="dialog"
        className="flex h-full w-full items-center gap-2.5 px-4 py-3 text-left active:bg-surface-2"
      >
        <CalendarClock size={20} strokeWidth={1.75} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate tabular-nums">{formatDateTime(value)}</span>
        {flagged && <TriangleAlert size={16} className="shrink-0 text-liability" aria-hidden />}
      </button>
      <DateTimePickerSheet open={open} value={value} onClose={close} onPick={onChange} />
    </>
  );
}
