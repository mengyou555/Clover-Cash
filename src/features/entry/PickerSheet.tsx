import { BottomSheet } from '../../components/BottomSheet';
import { ItemAvatar } from '../../components/Icon';
import { useT } from '../../i18n';

export interface PickerItem {
  id: string;
  name: string;
  icon: string;
  color: string;
  parentName?: string;
}

interface PickerSheetProps {
  open: boolean;
  title: string;
  /** A flat list… */
  items?: PickerItem[];
  /** …or titled sections (e.g. สินทรัพย์ / หนี้สิน for the payment method). */
  groups?: { title: string; items: PickerItem[] }[];
  selectedId?: string;
  onSelect: (item: PickerItem) => void;
  onClose: () => void;
}

/** Icon grid in a bottom sheet. Selecting an item hands it to the parent, which closes the sheet. */
export function PickerSheet({ open, title, items, groups, selectedId, onSelect, onClose }: PickerSheetProps) {
  const t = useT();
  const sections = groups ?? [{ title: '', items: items ?? [] }];
  const empty = sections.every((s) => s.items.length === 0);

  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      {empty ? (
        <p className="py-8 text-center text-muted">{t('emptyPicker')}</p>
      ) : (
        sections.map((s) => (
          <section key={s.title} className="mb-2">
            {s.title && <h3 className="px-2 pt-1 pb-2 text-sm font-semibold text-muted">{s.title}</h3>}
            <div className="grid grid-cols-4 gap-1">
              {s.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  tabIndex={open ? 0 : -1}
                  onClick={() => onSelect(item)}
                  aria-pressed={item.id === selectedId}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl px-1 py-3 transition active:scale-95 ${item.id === selectedId ? 'bg-surface-2' : ''}`}
                >
                  <ItemAvatar icon={item.icon} color={item.color} size={48} />
                  {item.parentName && <span className="line-clamp-1 w-full text-center text-[10px] leading-tight text-muted">{item.parentName}</span>}
                  <span className="line-clamp-2 text-center text-xs leading-tight">{t.display(item.name)}</span>
                </button>
              ))}
            </div>
          </section>
        ))
      )}
    </BottomSheet>
  );
}
