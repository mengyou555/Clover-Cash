import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { History, NotebookPen } from 'lucide-react';
import { useT } from '../../i18n';
import { buildVocabulary, completion, filterHistory } from '../../lib/noteSuggest';

interface NoteInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Enter with nothing to complete or pick: save the entry. */
  onSubmit: () => void;
  placeholder: string;
  /** Past notes, newest first. */
  history: string[];
}

/**
 * The greyed preview as [hidden part, shown part]. A completion can start with a Thai vowel or tone
 * mark ("ข้าวม" + "ันไก่") that can't be drawn apart from its letter, so the split moves back to
 * the start of that whole character; the repeated letter sits exactly under the typed one.
 */
export function splitGhost(value: string, ghost: string): [string, string] {
  const full = value + ghost;
  let at = 0;
  for (const { index, segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(full)) {
    if (index + segment.length > value.length) {
      at = index;
      break;
    }
    at = index + segment.length;
  }
  return [full.slice(0, at), full.slice(at)];
}

/** "ข้าว<b>มัน</b>ไก่": the typed part of an option in bold. */
function highlight(text: string, query: string): ReactNode {
  const q = query.trim();
  const at = q ? text.toLocaleLowerCase().indexOf(q.toLocaleLowerCase()) : -1;
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <b className="font-bold text-text">{text.slice(at, at + q.length)}</b>
      {text.slice(at + q.length)}
    </>
  );
}

/**
 * Note field with history, typeahead and autocomplete:
 * - focus → a dropdown of past notes (newest first);
 * - typing → the list narrows, and the likeliest ending appears greyed after the caret;
 * - tap an option, or Enter / Tab to take the highlighted option or the greyed ending;
 *   ↑/↓ move through the list, Esc closes it.
 * The list opens upward because the numpad sits right below the field.
 */
export function NoteInput({ value, onChange, onSubmit, placeholder, history }: NoteInputProps) {
  const t = useT();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  /** Highlighted option (-1 = none; Enter/Tab then take the greyed completion). */
  const [active, setActive] = useState(-1);

  const vocabulary = useMemo(() => buildVocabulary(history), [history]);
  const options = useMemo(() => filterHistory(history, value), [history, value]);
  const ghost = useMemo(() => completion(history, vocabulary, value), [history, vocabulary, value]);
  const ghostSplit = useMemo(() => splitGhost(value, ghost), [value, ghost]);
  const showList = open && options.length > 0;
  // The ghost is drawn over the input; once the text scrolls inside the field it can't line up.
  const fits = !input.current || input.current.scrollWidth <= input.current.clientWidth;

  const fill = (text: string) => {
    onChange(text);
    setActive(-1);
  };
  /** Takes the highlighted option, else the greyed completion. False when there's neither. */
  const accept = () => {
    if (showList && active >= 0) {
      fill(options[active]);
      setOpen(false);
      return true;
    }
    if (ghost) {
      fill(value + ghost);
      return true;
    }
    return false;
  };

  return (
    <div className="relative">
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t('recentNotes')}
          className="absolute right-2 bottom-full left-2 z-20 mb-1 max-h-52 overflow-y-auto rounded-2xl bg-surface-2 py-1 shadow-[0_-8px_24px_rgba(0,0,0,0.25)]"
          style={{ animation: 'fade-in 120ms ease-out' }}
        >
          {options.map((note, i) => (
            <li
              key={note}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keep focus (and the phone keyboard) on the field while picking.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                fill(note);
                setOpen(false);
              }}
              className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 text-muted ${i === active ? 'bg-surface-3' : 'active:bg-surface-3'}`}
            >
              <History size={16} className="shrink-0" />
              <span className="truncate">{highlight(note, value)}</span>
            </li>
          ))}
        </ul>
      )}

      <label className="flex items-center gap-3 px-4 py-3">
        <NotebookPen size={20} strokeWidth={1.75} className="shrink-0 text-muted" />
        <span className="relative min-w-0 flex-1">
          {/* Greyed completion, lined up after the typed text. */}
          {ghost && fits && (
            <span className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre" aria-hidden>
              <span className="invisible">{ghostSplit[0]}</span>
              <span className="text-muted/60">{ghostSplit[1]}</span>
            </span>
          )}
          <input
            ref={input}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              setOpen(false);
              setActive(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (!options.length) return;
                e.preventDefault();
                setOpen(true);
                const n = options.length;
                setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % n : (i <= 0 ? n : i) - 1));
              } else if (e.key === 'Escape' && showList) {
                // Close the list only; the entry screen stays open.
                e.preventDefault();
                e.stopPropagation();
                e.nativeEvent.stopImmediatePropagation();
                setOpen(false);
                setActive(-1);
              } else if (e.key === 'Tab') {
                if (accept()) e.preventDefault();
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (!accept()) onSubmit();
              }
            }}
            placeholder={placeholder}
            role="combobox"
            aria-label={t('note')}
            aria-autocomplete="both"
            aria-expanded={showList}
            aria-controls={showList ? listId : undefined}
            aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            maxLength={120}
            className="relative w-full bg-transparent outline-none placeholder:text-muted/60"
          />
        </span>
      </label>
    </div>
  );
}
