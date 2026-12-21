import { AlertTriangle, Clock, IndianRupee, Package, Percent, TrendingUp } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { formatDays, formatInrCompact, formatInrExact, formatNumber, formatPercent } from '@/lib/format';
import type { KpiSummary } from '@/types/shipment';

interface KpiCardsProps {
  kpis: KpiSummary;
  excludeOutliers10x: boolean;
  asOfDate: string;
}

export function KpiCards({ kpis, excludeOutliers10x, asOfDate }: KpiCardsProps) {
  const gpNegative = kpis.grossProfitInr < 0;

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-5">
      {/* Total Revenue */}
      <Card className="p-4.5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Total Revenue
          </span>
          <span className="rounded-lg bg-[#0f2942]/8 p-1.5 text-[#0f2942]">
            <IndianRupee className="h-3.5 w-3.5" />
          </span>
        </div>
        <div
          className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums"
          title={formatInrExact(kpis.revenueInr)}
        >
          {formatInrCompact(kpis.revenueInr)}
        </div>
        <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
          {formatInrExact(kpis.revenueInr)}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2 text-[10px] text-slate-500 tabular-nums">
          <span>INR: {kpis.byCurrency.INR.jobs}</span>
          <span>·</span>
          <span>USD: {kpis.byCurrency.USD.jobs}</span>
          <span>·</span>
          <span>AED: {kpis.byCurrency.AED.jobs}</span>
        </div>
      </Card>

      {/* Gross Profit */}
      <Card className="p-4.5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Gross Profit
          </span>
          <span
            className={`rounded-lg p-1.5 ${
              gpNegative
                ? 'bg-rose-50 text-rose-700'
                : 'bg-teal-50 text-teal-700'
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
          </span>
        </div>
        <div
          className={`mt-2.5 text-2xl font-bold tracking-tight tabular-nums ${
            gpNegative ? 'text-rose-700' : 'text-slate-900'
          }`}
          title={formatInrExact(kpis.grossProfitInr)}
        >
          {formatInrCompact(kpis.grossProfitInr)}
        </div>
        <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
          {formatInrExact(kpis.grossProfitInr)}
        </div>
        <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500 tabular-nums">
          Revenue − Cost ({formatInrCompact(kpis.revenueInr - kpis.grossProfitInr)})
        </div>
      </Card>

      {/* GP Percentage */}
      <Card className="p-4.5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            GP Percentage
          </span>
          <span className="rounded-lg bg-teal-50 p-1.5 text-teal-700">
            <Percent className="h-3.5 w-3.5" />
          </span>
        </div>
        <div
          className={`mt-2.5 text-2xl font-bold tracking-tight tabular-nums ${
            kpis.gpPct !== null && kpis.gpPct < 0 ? 'text-rose-700' : 'text-slate-900'
          }`}
        >
          {formatPercent(kpis.gpPct)}
        </div>
        <div className="mt-1.5 text-[11px] text-slate-500">
          Weighted: Total GP ÷ Total Revenue
        </div>
        <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
          {kpis.negativeMarginCount > 0 ? (
            <span className="inline-flex items-center gap-1 font-medium text-rose-700">
              <AlertTriangle className="h-3 w-3" />
              {kpis.negativeMarginCount} negative-margin job{kpis.negativeMarginCount === 1 ? '' : 's'}
            </span>
          ) : (
            'No negative-margin jobs'
          )}
        </div>
      </Card>

      {/* Total Jobs */}
      <Card className="p-4.5">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Total Jobs
          </span>
          <span className="rounded-lg bg-sky-50 p-1.5 text-sky-700">
            <Package className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
          {formatNumber(kpis.jobs)}
        </div>
        <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
          {kpis.deliveredNoInvoiceCount} delivered w/o invoice
        </div>
        <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500">
          {excludeOutliers10x
            ? '10× outlier sensitivity active'
            : kpis.outlier10xCount > 0
              ? `Includes ${kpis.outlier10xCount} flagged 10× outlier${kpis.outlier10xCount === 1 ? '' : 's'}`
              : 'No 10× outliers in selection'}
        </div>
      </Card>

      {/* Average Payment Days */}
      <Card className="p-4.5 sm:col-span-2 xl:col-span-1">
        <div className="flex items-start justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            Avg Payment Days
          </span>
          <span className="rounded-lg bg-amber-50 p-1.5 text-amber-700">
            <Clock className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
          {formatDays(kpis.avgPaymentDays)}
        </div>
        <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
          {kpis.paidJobsEligible} eligible paid
          {kpis.medianPaymentDays !== null ? ` · Med ${kpis.medianPaymentDays.toFixed(0)} d` : ''}
        </div>
        <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500 tabular-nums">
          <span className={kpis.unpaidOver60DaysCount > 0 ? 'font-medium text-amber-800' : ''}>
            {kpis.unpaidOver60DaysCount} unpaid &gt;60d
          </span>{' '}
          (as of {asOfDate})
          {kpis.paidJobsExcludedAmbiguous > 0 && (
            <span className="block text-slate-400">
              Excl. {kpis.paidJobsExcludedAmbiguous} ambiguous paid date{kpis.paidJobsExcludedAmbiguous === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}
