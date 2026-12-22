import { AlertTriangle, X, RotateCcw, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/controls';
import { Badge } from '@/components/ui/badge';
import { ALT_AS_OF_DATE, DEFAULT_AS_OF_DATE, DEFAULT_FX_RATES } from '@/lib/analytics';
import { formatInrExact, formatPercent } from '@/lib/format';
import type { FxRates, KpiSummary } from '@/types/shipment';
import { useState, useEffect } from 'react';

interface AssumptionsDrawerProps {
  open: boolean;
  onClose: () => void;
  fxRates: FxRates;
  onApplyFxRates: (rates: FxRates) => void;
  asOfDate: string;
  onChangeAsOfDate: (date: string) => void;
  excludeOutliers10x: boolean;
  onToggleOutliers: (exclude: boolean) => void;
  withOutliers: KpiSummary;
  withoutOutliers: KpiSummary;
}

export function AssumptionsDrawer({
  open,
  onClose,
  fxRates,
  onApplyFxRates,
  asOfDate,
  onChangeAsOfDate,
  excludeOutliers10x,
  onToggleOutliers,
  withOutliers,
  withoutOutliers,
}: AssumptionsDrawerProps) {
  const [usdInput, setUsdInput] = useState(String(fxRates.USD));
  const [aedInput, setAedInput] = useState(String(fxRates.AED));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUsdInput(String(fxRates.USD));
    setAedInput(String(fxRates.AED));
    setError(null);
  }, [fxRates, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const usd = Number(usdInput);
    const aed = Number(aedInput);
    if (!Number.isFinite(usd) || usd <= 0 || usd > 500) {
      setError('USD → INR rate must be a positive number between 0 and 500.');
      return;
    }
    if (!Number.isFinite(aed) || aed <= 0 || aed > 200) {
      setError('AED → INR rate must be a positive number between 0 and 200.');
      return;
    }
    setError(null);
    onApplyFxRates({ INR: 1, USD: usd, AED: aed });
  };

  const handleResetFx = () => {
    onApplyFxRates({ ...DEFAULT_FX_RATES });
    setUsdInput(String(DEFAULT_FX_RATES.USD));
    setAedInput(String(DEFAULT_FX_RATES.AED));
    setError(null);
  };

  const revDelta = withoutOutliers.revenueInr - withOutliers.revenueInr;
  const gpDelta = withoutOutliers.grossProfitInr - withOutliers.grossProfitInr;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Reporting assumptions and exchange rates"
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Reporting Assumptions & FX
            </h2>
            <p className="text-[11px] text-slate-500">
              Adjust indicative rates & sensitivity without modifying source data
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close panel">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Disclaimer */}
          <div className="flex gap-2.5 rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-[11px] leading-relaxed text-sky-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
            <div>
              <strong>Indicative Exchange Rates:</strong> Default rates (USD = ₹84.00,
              AED = ₹22.90) are configurable reporting assumptions — <em>not</em> verified
              historical booking-date spot rates. Calculations aggregate exact native
              currency values using BigInt scaled arithmetic before rounding once.
            </div>
          </div>

          {/* FX Rate Form */}
          <form onSubmit={handleApply} className="space-y-3 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Exchange Rates (to INR)
              </span>
              <Badge variant="outline">INR = 1.00 fixed</Badge>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">USD → INR</span>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={usdInput}
                  onChange={(e) => setUsdInput(e.target.value)}
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-slate-600">AED → INR</span>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={aedInput}
                  onChange={(e) => setAedInput(e.target.value)}
                />
              </label>
            </div>

            {error && (
              <p className="text-[11px] font-medium text-rose-700">{error}</p>
            )}

            <div className="flex gap-2">
              <Button type="submit" size="sm" className="flex-1">
                Apply FX Rates
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleResetFx}>
                <RotateCcw className="h-3 w-3" />
                Reset Default
              </Button>
            </div>
          </form>

          {/* Reporting As-Of Date */}
          <div className="space-y-2.5 rounded-xl border border-slate-200 p-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-800">
                Reporting As-Of Date (AR Aging)
              </span>
              <Select
                value={asOfDate}
                onChange={(e) => onChangeAsOfDate(e.target.value)}
              >
                <option value={DEFAULT_AS_OF_DATE}>
                  2026-12-21 (Default — Audit Date)
                </option>
                <option value={ALT_AS_OF_DATE}>
                  2026-12-15 (Alternative — Max Dataset Date)
                </option>
              </Select>
            </label>
            <p className="text-[11px] text-slate-500">
              Controls which unpaid invoiced jobs exceed 60 days. Paid jobs with ambiguous
              payment dates are never classified as unpaid.
            </p>
          </div>

          {/* 10x Outlier Sensitivity Toggle */}
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div className="text-xs font-semibold text-amber-950">
                    10× Financial Outlier Sensitivity
                  </div>
                  <p className="mt-0.5 text-[11px] text-amber-900/85">
                    {withOutliers.outlier10xCount} flagged job
                    {withOutliers.outlier10xCount === 1 ? '' : 's'} in current filters
                    (rev/cost or cost/rev &gt; 2.0×). Originals are never modified.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={excludeOutliers10x}
                onChange={(e) => onToggleOutliers(e.target.checked)}
                aria-label="Exclude flagged 10x outliers"
                className="mt-0.5 h-4 w-4 rounded border-amber-400 accent-[#0f2942] cursor-pointer"
              />
            </div>

            <div className="overflow-hidden rounded-lg border border-amber-200/80 bg-white text-[11px]">
              <table className="w-full tabular-nums">
                <thead className="bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-2.5 py-2 text-left">Metric</th>
                    <th className="px-2.5 py-2 text-right">Incl. Outliers</th>
                    <th className="px-2.5 py-2 text-right">Excl. Outliers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="px-2.5 py-1.5 text-slate-600">Jobs</td>
                    <td className="px-2.5 py-1.5 text-right font-medium">{withOutliers.jobs}</td>
                    <td className="px-2.5 py-1.5 text-right font-medium">{withoutOutliers.jobs}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1.5 text-slate-600">Revenue</td>
                    <td className="px-2.5 py-1.5 text-right">{formatInrExact(withOutliers.revenueInr)}</td>
                    <td className="px-2.5 py-1.5 text-right">{formatInrExact(withoutOutliers.revenueInr)}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1.5 text-slate-600">Gross Profit</td>
                    <td className="px-2.5 py-1.5 text-right">{formatInrExact(withOutliers.grossProfitInr)}</td>
                    <td className="px-2.5 py-1.5 text-right">{formatInrExact(withoutOutliers.grossProfitInr)}</td>
                  </tr>
                  <tr>
                    <td className="px-2.5 py-1.5 text-slate-600">GP %</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold">{formatPercent(withOutliers.gpPct)}</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold">{formatPercent(withoutOutliers.gpPct)}</td>
                  </tr>
                </tbody>
              </table>
              <div className="border-t border-amber-100 bg-amber-50/40 px-2.5 py-1.5 text-[10px] text-amber-900 tabular-nums">
                Exclusion delta: Rev {revDelta >= 0 ? '+' : ''}
                {formatInrExact(revDelta)} · GP {gpDelta >= 0 ? '+' : ''}
                {formatInrExact(gpDelta)}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
