import { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  /** e.g. Undo after a delete. */
  action?: { label: string; onClick: () => void };
}

export function Toast({ toast, onDone }: { toast?: ToastMessage; onDone: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(onDone, toast.action ? 4500 : 2000);
    return () => clearTimeout(id);
  }, [toast, onDone]);

  if (!toast) return null;
  return (
    <div
      key={toast.id}
      role="status"
      className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 z-50 flex max-w-[92%] -translate-x-1/2 items-center gap-3 rounded-full bg-surface-3 py-2 pr-2 pl-4 text-sm font-semibold"
      style={{ animation: 'toast-in 200ms ease-out' }}
    >
      <span className="truncate">{toast.text}</span>
      {toast.action ? (
        <button
          type="button"
          onClick={() => {
            toast.action!.onClick();
            onDone();
          }}
          className="shrink-0 rounded-full bg-accent px-3 py-1 text-on-accent"
        >
          {toast.action.label}
        </button>
      ) : (
        <span className="pr-2" />
      )}
    </div>
  );
}
