import { useEffect, useState, type FormEvent } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { RESET_PASSWORD_MIN_LENGTH, hasSettingsResetPassword, resetAllDataWithPassword, setSettingsResetPassword } from '../../db/resetSettings';
import { useT } from '../../i18n';

interface ResetSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}

type Mode = 'setup' | 'reset';

export function ResetSettingsSheet({ open, onClose, onDone }: ResetSettingsSheetProps) {
  const t = useT();
  const [mode, setMode] = useState<Mode>('setup');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setConfirmation('');
      setError('');
      setReady(false);
      return;
    }

    try {
      setMode(hasSettingsResetPassword() ? 'reset' : 'setup');
      setError('');
      setReady(true);
    } catch {
      setError(t('resetPasswordReadFailed'));
      setReady(false);
    }
    setPassword('');
    setConfirmation('');
  }, [open]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    if (mode === 'setup') {
      if (password.length < RESET_PASSWORD_MIN_LENGTH) return setError(t('resetPasswordTooShort'));
      if (password !== confirmation) return setError(t('resetPasswordMismatch'));
    }

    setBusy(true);
    try {
      if (mode === 'setup') {
        await setSettingsResetPassword(password);
        onDone(t('resetPasswordSaved'));
        return;
      }

      if (!(await resetAllDataWithPassword(password))) {
        setError(t('resetPasswordWrong'));
        return;
      }
      onDone(t('resetSettingsDone'));
    } catch {
      setError(mode === 'setup' ? t('resetPasswordSetupFailed') : t('resetSettingsFailed'));
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'setup' ? t('resetPasswordSetup') : t('resetSettings');

  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <form onSubmit={submit} className="space-y-4 px-2">
        <p className="text-sm text-muted">
          {mode === 'setup' ? t('resetPasswordSetupHint') : t('resetSettingsWarning')}
        </p>
        <label className="block space-y-2">
          <span className="text-sm font-semibold">{t('resetPasswordField')}</span>
          <input
            type="password"
            autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={mode === 'setup' ? RESET_PASSWORD_MIN_LENGTH : undefined}
            required
            autoFocus={open}
            className="w-full rounded-xl bg-surface-2 px-4 py-3 outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
        {mode === 'setup' && (
          <label className="block space-y-2">
            <span className="text-sm font-semibold">{t('resetPasswordConfirm')}</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              minLength={RESET_PASSWORD_MIN_LENGTH}
              required
              className="w-full rounded-xl bg-surface-2 px-4 py-3 outline-none focus:ring-2 focus:ring-accent"
            />
          </label>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-liability">{error}</p>}
        <button
          type="submit"
          disabled={busy || !ready}
          className={`w-full rounded-xl py-3.5 font-bold transition active:scale-[0.98] disabled:opacity-40 ${
            mode === 'setup' ? 'bg-accent text-on-accent' : 'bg-expense text-white'
          }`}
        >
          {busy ? t('working') : mode === 'setup' ? t('save') : t('resetSettingsButton')}
        </button>
      </form>
    </BottomSheet>
  );
}
