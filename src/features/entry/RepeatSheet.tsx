import { useEffect, useState } from 'react';
import { Check, Clock } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { Wheel } from '../../components/DateTimePickerSheet';
import { DEFAULT_REPEAT_TIME, type RepeatChoice } from '../../db/recurring';
import type { Weekday } from '../../db/types';
import { useT, type Translator } from '../../i18n';
import { weekdayName } from '../../lib/datetime';
import { FREQUENCIES } from '../../lib/recurrence';

const WEEK: Weekday[] = [0, 1, 2, 3, 4, 5, 6]; // Sunday first

const pad = (n: number) => String(n).padStart(2, '0');
export const formatRepeatTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/** "ทุกเดือน · 00:00" / "Every Mon, Fri · 08:30" */
export function repeatLabel(r: RepeatChoice | null, t: Translator): string {
  if (!r) return t('repeatNone');
  const when = r.frequency !== 'weekly'
    ? t(r.frequency)
    : t('weeklyOn', { days: WEEK.filter((d) => r.weekdays.includes(d)).map((d) => weekdayName(d, t.locale)).join(', ') });
  return r.time === undefined ? when : `${when} · ${formatRepeatTime(r.time)}`;
}

interface RepeatSheetProps {
  open: boolean;
  value: RepeatChoice | null;
  /** False when editing an existing rule (stopping it is "delete", not "does not repeat"). */
  allowNone?: boolean;
  onChange: (value: RepeatChoice | null) => void;
  onClose: () => void;
}

/**
 * Options in the required order: none, every day, month, year, 2 / 3 / 6 months, then specific
 * weekdays (multi-select). Picking a row applies and closes; weekdays apply with "Done".
 */
export function RepeatSheet({ open, value, allowNone = true, onChange, onClose }: RepeatSheetProps) {
  const t = useT();
  const [days, setDays] = useState<Weekday[]>([]);
  /** Minutes after midnight; new repeats default to the start of a new day. */
  const [time, setTime] = useState(DEFAULT_REPEAT_TIME);

  useEffect(() => {
    if (!open) return;
    setDays(value?.frequency === 'weekly' ? value.weekdays : []);
    setTime(value?.time ?? DEFAULT_REPEAT_TIME);
  }, [open, value]);

  const pick = (v: RepeatChoice | null) => {
    onChange(v && { ...v, time });
    onClose();
  };
  const toggle = (d: Weekday) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]));

  const row = (label: string, selected: boolean, v: RepeatChoice | null) => (
    <button
      key={label}
      type="button"
      onClick={() => pick(v)}
      aria-pressed={selected}
      className="flex w-full items-center justify-between rounded-xl px-3 py-3 text-left font-semibold active:bg-surface-2"
    >
      {label}
      {selected && <Check size={20} className="text-accent" />}
    </button>
  );

  return (
    <BottomSheet open={open} onClose={onClose} title={t('repeat')}>
      <div className="px-1">
        {/* When each repeat is recorded. 00:00 = as the new day starts. */}
        <div className="mb-2 flex items-center gap-3 border-b border-surface-2 px-3 pb-3">
          <span className="flex flex-1 flex-col">
            <span className="flex items-center gap-1.5 font-semibold"><Clock size={16} className="text-muted" /> {t('repeatTime')}</span>
            <span className="text-sm text-muted">{time === 0 ? t('repeatAtNewDay') : t('repeatAtTime', { time: formatRepeatTime(time) })}</span>
          </span>
          <Wheel count={24} value={Math.floor(time / 60)} onChange={(h) => setTime(h * 60 + (time % 60))} label={t('hour')} />
          <span className="text-xl font-bold">:</span>
          <Wheel count={60} value={time % 60} onChange={(m) => setTime(Math.floor(time / 60) * 60 + m)} label={t('minute')} />
        </div>

        {allowNone && row(t('repeatNone'), value === null, null)}
        {FREQUENCIES.map((f) => row(t(f), value?.frequency === f, { frequency: f, weekdays: [], time }))}

        <h3 className="mt-3 px-3 pb-2 text-sm font-semibold text-muted">{t('specificDays')}</h3>
        <div className="grid grid-cols-7 gap-1.5 px-1">
          {WEEK.map((d) => {
            const on = days.includes(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => toggle(d)}
                aria-pressed={on}
                aria-label={weekdayName(d, t.locale, 'long')}
                className={`aspect-square rounded-full text-sm font-bold transition active:scale-90 ${on ? 'bg-accent text-on-accent' : 'bg-surface-2 text-muted'}`}
              >
                {weekdayName(d, t.locale)}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={days.length === 0}
          onClick={() => pick({ frequency: 'weekly', weekdays: [...days].sort(), time })}
          className="mt-4 w-full rounded-xl bg-accent py-3 font-bold text-on-accent transition active:scale-[0.98] disabled:opacity-30"
        >
          {t('done')}
        </button>
      </div>
    </BottomSheet>
  );
}
