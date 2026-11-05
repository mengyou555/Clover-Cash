import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { setSetting } from '../../db/settings';
import { useT } from '../../i18n';
import { configuredDefaultName, loadDeviceName } from '../../lib/deviceName';
import { NameSheet } from './NameSheet';

/**
 * Asks for the rider's name once, on first launch, when there's nothing better to greet them with:
 * no name set and no phone name (browsers and desktop don't expose one). Saving or dismissing both
 * count as asked.
 */
export function FirstRunName() {
  const t = useT();
  const rows = useLiveQuery(() => db.settings.bulkGet(['userName', 'namePrompted']), []);
  const [open, setOpen] = useState(false);
  const needed = rows !== undefined && !rows[0]?.value && !rows[1]?.value && !configuredDefaultName();

  useEffect(() => {
    if (!needed) return;
    let alive = true;
    loadDeviceName().then((device) => alive && !device && setOpen(true));
    return () => {
      alive = false;
    };
  }, [needed]);

  const close = useCallback(() => {
    setOpen(false);
    setSetting('namePrompted', true);
  }, []);

  return <NameSheet open={open} name="" title={t('welcomeName')} onClose={close} />;
}
