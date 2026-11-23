import { useState } from 'react';
import { Pencil, Plus, Tag as TagIcon, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PageHeader } from '../../components/PageHeader';
import { removeTag, saveTag } from '../../db/catalog';
import { db } from '../../db/db';
import type { Tag } from '../../db/types';
import { useT } from '../../i18n';

interface TagManagerScreenProps {
  onBack: () => void;
  onToast: (text: string) => void;
}

export function TagManagerScreen({ onBack, onToast }: TagManagerScreenProps) {
  const t = useT();
  const tags = useLiveQuery(() => db.tags.orderBy('order').toArray(), []) ?? [];
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Tag>();
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string>();

  const save = async () => {
    const clean = name.trim();
    if (!clean) {
      setError(t('tagNameRequired'));
      return;
    }
    const normalized = clean.normalize('NFKC').toLocaleLowerCase();
    if (tags.some((tag) => tag.id !== editing?.id && tag.name.normalize('NFKC').toLocaleLowerCase() === normalized)) {
      setError(t('tagExists'));
      return;
    }
    await saveTag(clean, editing?.id);
    setName('');
    setEditing(undefined);
    setError('');
    onToast(t(editing ? 'tagSaved' : 'tagAdded'));
  };

  const startEdit = (tag: Tag) => {
    setEditing(tag);
    setName(tag.name);
    setError('');
    setConfirmDelete(undefined);
  };

  const cancelEdit = () => {
    setEditing(undefined);
    setName('');
    setError('');
  };

  const deleteSelected = async (tag: Tag) => {
    if (confirmDelete !== tag.id) {
      setConfirmDelete(tag.id);
      return;
    }
    await removeTag(tag.id);
    if (editing?.id === tag.id) cancelEdit();
    setConfirmDelete(undefined);
    onToast(t('tagDeleted'));
  };

  return (
    <div className="mx-auto max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6">
      <PageHeader title={t('tags')} onBack={onBack} />

      <form
        className="mt-4 flex items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="min-w-0 flex-1">
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
            maxLength={30}
            aria-label={t('tagName')}
            placeholder={t('tagName')}
            className="w-full rounded-xl bg-surface px-4 py-3 outline-none placeholder:text-muted focus:ring-2 focus:ring-accent"
          />
          {error && <p className="mt-1 px-1 text-sm text-expense">{error}</p>}
        </div>
        <button
          type="submit"
          disabled={!name.trim()}
          aria-label={t(editing ? 'save' : 'add')}
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 font-bold text-on-accent active:scale-95 disabled:opacity-40"
        >
          {editing ? t('save') : <><Plus size={18} />{t('add')}</>}
        </button>
        {editing && (
          <button type="button" onClick={cancelEdit} className="min-h-11 rounded-xl bg-surface px-3 font-semibold active:bg-surface-2">
            {t('cancel')}
          </button>
        )}
      </form>

      {!tags.length ? (
        <div className="py-16 text-center text-muted">{t('tagsEmpty')}</div>
      ) : (
        <ul className="mt-4 divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
          {tags.map((tag) => (
            <li key={tag.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <TagIcon size={18} className="shrink-0" style={{ color: tag.color }} />
              <span className="min-w-0 flex-1 truncate font-semibold">{tag.name}</span>
              <button type="button" onClick={() => startEdit(tag)} aria-label={`${t('edit')} ${tag.name}`} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 text-muted active:bg-surface-2">
                <Pencil size={18} />
              </button>
              <button
                type="button"
                onClick={() => void deleteSelected(tag)}
                aria-label={t(confirmDelete === tag.id ? 'tapAgainDelete' : 'deleteEntry')}
                className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2 ${confirmDelete === tag.id ? 'text-expense' : 'text-muted'} active:bg-surface-2`}
              >
                <Trash2 size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
