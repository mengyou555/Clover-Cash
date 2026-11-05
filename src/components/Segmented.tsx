interface SegmentedProps<T extends string> {
  options: { value: T; label: string; activeClass?: string }[];
  value: T;
  onChange: (value: T) => void;
  size?: 'md' | 'lg';
  label: string;
}

export function Segmented<T extends string>({ options, value, onChange, size = 'md', label }: SegmentedProps<T>) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-xl bg-surface p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-lg font-semibold transition ${size === 'lg' ? 'py-2.5 text-base' : 'py-1.5 text-sm'} ${on ? `bg-surface-2 ${o.activeClass ?? 'text-text'}` : 'text-muted'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
