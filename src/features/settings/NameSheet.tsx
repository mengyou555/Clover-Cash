import { useEffect, useState } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { setSetting } from '../../db/settings';
import { useT } from '../../i18n';

export function NameSheet({ open, name, placeholder, title, onClose }: { open: boolean; name: string; placeholder?: string; title?: string; onClose: () => void }) {
  const t = useT();
  const [value, setValue] = useState('');
  useEffect(() => {
    if (open) setValue(name);
  }, [open, name]);

  const save = async () => {
    await setSetting('userName', value.trim().slice(0, 30));
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={title ?? t('yourName')}>
      <div className="space-y-3 px-2">
        <input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          placeholder={placeholder || t('defaultName')}
          aria-label={t('name')}
          maxLength={30}
          className="w-full rounded-xl bg-surface-2 px-4 py-3 text-lg font-semibold outline-none placeholder:text-muted/60 focus:ring-2 focus:ring-accent"
        />
        <button type="button" onClick={save} className="w-full rounded-xl bg-accent py-3 font-bold text-on-accent active:scale-[0.98]">
          {t('save')}
        </button>
      </div>
    </BottomSheet>
  );
}
