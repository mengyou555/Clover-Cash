import { useRef, useState } from 'react';
import { ChevronUp, Ellipsis, ImagePlus } from 'lucide-react';
import { BASIC_ICON_KEYS, EMOJI_PREFIX, Icon, IMAGE_PREFIX, isEmojiIcon, isImageIcon, MORE_ICON_KEYS } from '../../components/Icon';
import { Segmented } from '../../components/Segmented';
import { useT } from '../../i18n';
import { lastEmoji, photoToIcon } from '../../lib/imageIcon';

/** Rider-life emoji, drawn by the phone's own emoji font. The keyboard field reaches every other one. */
const EMOJI = [
  '⛽', '🛵', '🍜', '🍚', '☕', '🧋', '🍱', '🔧', '🛠️', '📱', '🏠', '🅿️',
  '💰', '🪙', '💵', '🐷', '🎁', '🛒', '🧾', '👛', '💳', '🏦', '📦', '🚗',
  '💊', '👶', '🐶', '🎮', '🍺', '🚬', '✂️', '👕', '💡', '💧', '📶', '⭐',
];

type Mode = 'icon' | 'emoji' | 'photo';

interface IconPickerProps {
  value: string;
  color: string;
  onChange: (icon: string) => void;
}

/** Library icons (basic first; "…" expands the rest), the phone's emoji, or a photo. */
export function IconPicker({ value, color, onChange }: IconPickerProps) {
  const t = useT();
  const [mode, setMode] = useState<Mode>(() => (isEmojiIcon(value) ? 'emoji' : isImageIcon(value) ? 'photo' : 'icon'));
  // Open straight away if the current icon lives in the extended set.
  const [expanded, setExpanded] = useState(() => MORE_ICON_KEYS.includes(value));
  const [typed, setTyped] = useState('');
  const [photoError, setPhotoError] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const selectedStyle = { backgroundColor: `${color}33`, boxShadow: `inset 0 0 0 2px ${color}` };

  const tile = (key: string) => {
    const on = key === value;
    return (
      <button
        key={key}
        type="button"
        onClick={() => onChange(key)}
        aria-label={isEmojiIcon(key) ? key.slice(EMOJI_PREFIX.length) : key}
        aria-pressed={on}
        className={`flex aspect-square items-center justify-center rounded-xl transition active:scale-90 ${on ? '' : 'bg-surface-2 text-muted'}`}
        style={on ? { ...selectedStyle, color } : undefined}
      >
        <Icon name={key} size={isEmojiIcon(key) ? 24 : 22} />
      </button>
    );
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange(IMAGE_PREFIX + (await photoToIcon(file)));
      setPhotoError(false);
    } catch {
      setPhotoError(true);
    }
  };

  return (
    <div className="space-y-3">
      <Segmented
        label={t('iconType')}
        options={[
          { value: 'icon' as const, label: t('iconTypeIcon') },
          { value: 'emoji' as const, label: t('iconTypeEmoji') },
          { value: 'photo' as const, label: t('iconTypePhoto') },
        ]}
        value={mode}
        onChange={setMode}
      />

      {mode === 'icon' && (
        <div className="grid grid-cols-6 gap-2">
          {BASIC_ICON_KEYS.map(tile)}
          {expanded && MORE_ICON_KEYS.map(tile)}
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? t('fewerIcons') : t('moreIcons')}
            aria-expanded={expanded}
            className="flex aspect-square items-center justify-center rounded-xl border-2 border-dashed border-surface-2 text-muted transition active:scale-90"
          >
            {expanded ? <ChevronUp size={22} /> : <Ellipsis size={22} />}
          </button>
        </div>
      )}

      {mode === 'emoji' && (
        <>
          {/* Any emoji from the phone's keyboard: the last one typed becomes the icon. */}
          <input
            value={typed}
            onChange={(e) => {
              const emoji = lastEmoji(e.target.value);
              setTyped(emoji ?? '');
              if (emoji) onChange(EMOJI_PREFIX + emoji);
            }}
            placeholder={t('emojiKeyboardHint')}
            aria-label={t('iconTypeEmoji')}
            className="w-full rounded-xl bg-surface-2 px-4 py-3 text-center text-lg outline-none placeholder:text-base placeholder:text-muted/70 focus:ring-2 focus:ring-accent"
          />
          <div className="grid grid-cols-6 gap-2">{EMOJI.map((e) => tile(EMOJI_PREFIX + e))}</div>
        </>
      )}

      {mode === 'photo' && (
        <>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-surface-2 py-4 font-semibold active:bg-surface-3"
          >
            {isImageIcon(value) ? (
              <img src={value.slice(IMAGE_PREFIX.length)} alt="" className="h-10 w-10 rounded-full object-cover" />
            ) : (
              <ImagePlus size={22} className="text-muted" />
            )}
            {isImageIcon(value) ? t('changePhoto') : t('choosePhoto')}
          </button>
          {photoError && <p className="text-center text-sm text-expense">{t('photoFailed')}</p>}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              pickPhoto(e.target.files?.[0]);
              e.target.value = ''; // allow picking the same photo again
            }}
          />
        </>
      )}
    </div>
  );
}
