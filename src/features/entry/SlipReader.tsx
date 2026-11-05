import { useEffect } from 'react';
import { ScanText, TriangleAlert, X } from 'lucide-react';
import { useT, type Translator } from '../../i18n';
import { formatDateTime } from '../../lib/datetime';
import { pushBack } from '../../lib/backStack';
import { bankName } from '../../lib/slip/banks';
import type { SlipWarning } from '../../lib/slip/check';

/** The "อ่านสลิป" pill above the amount. */
export function SlipButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-full bg-surface py-2 pr-3.5 pl-3 text-sm font-semibold text-muted transition active:scale-95 active:bg-surface-2"
    >
      <ScanText size={18} />
      {t('readSlip')}
    </button>
  );
}

/** Small amber marker for a value read from the slip with low confidence. */
export function CheckMark() {
  const t = useT();
  return (
    <span className="flex items-center gap-1 text-xs font-semibold text-muted">
      <TriangleAlert size={14} className="text-liability" aria-hidden />
      {t('slipCheck')}
    </span>
  );
}

/** Covers the entry screen while a slip is read; Back/Esc or the button cancels. */
export function SlipBusy({ preview, progress, onCancel }: { preview?: string; progress: number; onCancel: () => void }) {
  const t = useT();
  useEffect(() => pushBack(onCancel), [onCancel]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);

  const pct = Math.round(progress * 100);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('slipReading')}
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 px-8"
      style={{ animation: 'fade-in 150ms ease-out' }}
    >
      <div className="w-full max-w-xs rounded-3xl bg-surface p-5 text-center">
        {preview && <img src={preview} alt="" className="mx-auto h-36 max-w-full rounded-xl object-contain" />}
        <p className="mt-4 font-semibold">{t('slipReading')}</p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(4, pct)}%` }} />
        </div>
        <button type="button" onClick={onCancel} className="mt-4 rounded-xl px-6 py-2.5 font-semibold text-muted active:bg-surface-2">
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

function warningText(w: SlipWarning, t: Translator): string {
  switch (w.kind) {
    case 'noQr': return t('slipWarnNoQr');
    case 'badQr': return t('slipWarnBadQr');
    case 'bankMismatch': return t('slipWarnBank', { bank: bankName(w.qrBank, t.lang) });
    case 'duplicate': return t('slipWarnDuplicate', { when: formatDateTime(w.at) });
    case 'futureDate': return t('slipWarnFuture');
  }
}

/** "…ATF01234": long references keep their distinctive end. */
const shortRef = (ref: string) => (ref.length > 12 ? `…${ref.slice(-8)}` : ref);

interface SlipCardProps {
  thumb: string;
  /** Sending bank from the QR ('' = TrueMoney), when there was a slip QR. */
  bank?: string;
  /** Non-bank slip source (e.g. TrueMoney) when there was no slip QR. */
  wallet?: string;
  slipRef?: string;
  warnings: SlipWarning[];
  onDiscard: () => void;
}

/** What was read from the slip, and any red flags. It never says a slip is genuine. */
export function SlipCard({ thumb, bank, wallet, slipRef, warnings, onDiscard }: SlipCardProps) {
  const t = useT();
  return (
    <div className="rounded-2xl bg-surface" style={{ animation: 'fade-in 180ms ease-out' }}>
      <div className="flex items-center gap-3 py-2 pr-1 pl-3">
        <img src={thumb} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover object-top" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 truncate text-sm font-semibold">
            <ScanText size={15} className="shrink-0 text-muted" aria-hidden />
            <span className="truncate">{t('slipFrom')}{bank !== undefined ? ` · ${bankName(bank, t.lang)}` : wallet ? ` · ${wallet}` : ''}</span>
          </div>
          {slipRef && <div className="truncate text-xs text-muted tabular-nums">{t('slipRef', { ref: shortRef(slipRef) })}</div>}
        </div>
        <button type="button" onClick={onDiscard} aria-label={t('slipDiscard')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted active:bg-surface-2">
          <X size={18} />
        </button>
      </div>
      {warnings.length > 0 && (
        <ul className="space-y-1.5 border-t border-surface-2 px-3 py-2.5" aria-live="polite">
          {warnings.map((w) => (
            <li key={w.kind} className="flex items-start gap-2 text-sm">
              <TriangleAlert size={16} className="mt-0.5 shrink-0 text-liability" aria-hidden />
              <span>{warningText(w, t)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
