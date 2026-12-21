import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

/** A card of rows, with an optional heading. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      {title && <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>}
      <div className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">{children}</div>
    </section>
  );
}

export function Row({ icon: I, label, value, onClick }: { icon: LucideIcon; label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
      <I size={20} strokeWidth={1.75} className="text-muted" />
      <span className="flex-1 font-semibold">{label}</span>
      {value && <span className="max-w-[45%] truncate text-muted tabular-nums">{value}</span>}
      <ChevronRight size={18} className="text-muted" />
    </button>
  );
}

export function Switch({ icon: I, label, hint, on, onToggle }: { icon: LucideIcon; label: string; hint: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-surface-2">
      <I size={20} strokeWidth={1.75} className="text-muted" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{hint}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-accent' : 'bg-surface-3'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-sm text-muted">{label}</div>
      {children}
    </div>
  );
}
