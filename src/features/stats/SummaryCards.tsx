import type { DaySummary } from '../../lib/ledger';
import { useT } from '../../i18n';
import { FIT_SMALL, fitText } from '../../lib/fit';
import { formatBaht } from '../../lib/money';

/** Money in, money out and what is left, above the charts. */
export function SummaryCards({ summary }: { summary: DaySummary }) {
  const t = useT();
  const { income, expense, net } = summary;
  // Spending left out of the expense total (credit top-ups) still lowers what is left: name it, so the figures add up.
  const hidden = income - expense - net;
  return (
    <section className="mt-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: t('totalIncome'), text: formatBaht(income), color: 'text-income' },
          { label: t('totalExpense'), text: formatBaht(expense), color: 'text-expense' },
          { label: t('trendNet'), text: formatBaht(net, { signed: true }), color: net < 0 ? 'text-expense' : 'text-text' },
        ].map((c) => (
          <div key={c.label} className="min-w-0 rounded-2xl bg-surface px-2 py-3">
            <div className="text-xs text-muted">{c.label}</div>
            <div className={`mt-0.5 truncate font-bold tabular-nums ${c.color} ${fitText(c.text, [[8, 'text-xl'], ...FIT_SMALL], 'text-xs')}`}>{c.text}</div>
          </div>
        ))}
      </div>
      {hidden > 0 && <p className="mt-1.5 px-1 text-right text-xs text-muted tabular-nums">{t('hiddenSpending')} {formatBaht(hidden)}</p>}
    </section>
  );
}
