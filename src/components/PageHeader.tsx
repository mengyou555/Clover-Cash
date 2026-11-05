import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useT } from '../i18n';

export function PageHeader({ title, onBack, action }: { title: string; onBack?: () => void; action?: ReactNode }) {
  const t = useT();
  return (
    <header className="flex items-center gap-2">
      {onBack && (
        <button type="button" onClick={onBack} aria-label={t('back')} className="-ml-2 rounded-full p-2 active:bg-surface-2">
          <ArrowLeft size={22} />
        </button>
      )}
      <h1 className="flex-1 truncate text-xl font-bold">{title}</h1>
      {action}
    </header>
  );
}
