import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, FileSpreadsheet } from 'lucide-react';
import { BottomSheet } from '../../components/BottomSheet';
import { Segmented } from '../../components/Segmented';
import { db } from '../../db/db';
import { allAccountTransactions } from '../../db/transactions';
import { useT } from '../../i18n';
import { buildExport } from '../../lib/exportData';
import { saveFile, toCsv, toXlsx } from '../../lib/exportFile';
import { periodRange } from '../../lib/stats';

type Range = 'month' | 'year' | 'all';
type Format = 'xlsx' | 'csv';

const FORMAT_OPTIONS = [
  { value: 'xlsx' as const, label: 'Excel (.xlsx)' },
  { value: 'csv' as const, label: 'CSV' },
];

function rangeBounds(range: Range): [number, number] {
  if (range === 'all') return [-Infinity, Infinity];
  const { from, to } = periodRange(range, Date.now());
  return [from, to];
}

/** File names carry the real (Gregorian) date so exported files sort correctly on disk. */
function fileName(range: Range, format: Format): string {
  const d = new Date();
  const y = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const stem = range === 'month' ? `${y}-${mm}` : range === 'year' ? `${y}` : `all-${y}${mm}${dd}`;
  return `Me2-${stem}.${format}`;
}

interface ExportSheetProps {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}

export function ExportSheet({ open, onClose, onDone }: ExportSheetProps) {
  const t = useT();
  const [range, setRange] = useState<Range>('month');
  const [format, setFormat] = useState<Format>('xlsx');
  const [busy, setBusy] = useState(false);
  const rangeOptions = [
    { value: 'month' as const, label: t('thisMonth') },
    { value: 'year' as const, label: t('thisYear') },
    { value: 'all' as const, label: t('all') },
  ];

  const count = useLiveQuery(() => {
    const [from, to] = rangeBounds(range);
    return db.transactions.where('datetime').between(from, to, true, false).count();
  }, [range]);

  const run = async () => {
    setBusy(true);
    try {
      const [from, to] = rangeBounds(range);
      const [txs, allAccountTxs, categories, accounts] = await Promise.all([
        db.transactions.where('datetime').between(from, to, true, false).toArray(),
        allAccountTransactions(),
        db.categories.toArray(),
        db.accounts.toArray(),
      ]);
      const sheets = buildExport({
        txs,
        allAccountTxs,
        categories: new Map(categories.map((c) => [c.id, c])),
        accounts: new Map(accounts.map((a) => [a.id, a])),
        lang: t.lang,
        display: t.display,
      });
      const blob = format === 'xlsx' ? await toXlsx(sheets) : toCsv(sheets[0]);
      const name = fileName(range, format);
      if (await saveFile(blob, name)) onDone(t('exported', { file: name }));
    } catch {
      onDone(t('exportFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={t('exportTitle')}>
      <div className="space-y-3 px-2">
        <Segmented label={t('period')} options={rangeOptions} value={range} onChange={setRange} />
        <Segmented label={t('fileFormat')} options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
        <div className="flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-3">
          <FileSpreadsheet size={22} className="text-accent" />
          <span className="flex-1 truncate text-sm font-semibold">{fileName(range, format)}</span>
          <span className="text-sm text-muted tabular-nums">{t('nEntries', { n: count ?? '–' })}</span>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={busy || !count}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-3.5 font-bold text-on-accent transition active:scale-[0.98] disabled:opacity-30"
        >
          <Download size={20} /> {t('exportBtn')}
        </button>
      </div>
    </BottomSheet>
  );
}
