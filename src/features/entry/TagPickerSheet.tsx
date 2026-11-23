import { Check, Tag as TagIcon } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import type { Tag } from '../../db/types';
import { useT } from '../../i18n';

interface TagPickerSheetProps {
  open: boolean;
  tags: Tag[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
}

export function TagPickerSheet({ open, tags, selectedIds, onToggle, onClose }: TagPickerSheetProps) {
  const t = useT();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('pickTags')}
      footer={(
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-accent py-3 font-bold text-on-accent active:scale-[0.98]">
          {t('done')}
        </button>
      )}
    >
      {tags.length ? (
        <div className="space-y-1">
          {tags.map((tag) => {
            const selected = selectedIds.includes(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggle(tag.id)}
                className={`flex w-full min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-left ${selected ? 'bg-surface-2' : 'active:bg-surface-2'}`}
              >
                <TagIcon size={18} style={{ color: tag.color }} />
                <span className="min-w-0 flex-1 truncate font-semibold">{tag.name}</span>
                {selected && <Check size={18} className="text-accent" />}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="py-8 text-center text-muted">{t('tagsEmpty')}</p>
      )}
    </BottomSheet>
  );
}
