import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FileWarning,
  Info,
  Lightbulb,
  SlidersHorizontal,
  TrendingDown,
} from 'lucide-react';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { ZoneBranchView } from '@/components/dashboard/ZoneBranchView';
import { MonthlyTrendChart } from '@/components/dashboard/MonthlyTrendChart';
import { SalespersonRanking } from '@/components/dashboard/SalespersonRanking';
import { ExceptionsTable } from '@/components/dashboard/ExceptionsTable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  buildExceptionRows,
  computeBranchMetrics,
  computeKpis,
  computeMonthlyTrend,
  computeSalespersonMetrics,
  computeZoneMetrics,
  countExcludedByMonthFilter,
  DEFAULT_FILTERS,
  filterShipments,
  getFilterOptions,
} from '@/lib/analytics';
import { formatInrCompact, formatPercent } from '@/lib/format';
import { deriveOverviewInsights, pluralize } from '@/lib/insights';
import type {
  DashboardFilters,
  ExceptionCategory,
  FxRates,
  KpiSummary,
  Shipment,
} from '@/types/shipment';

interface OverviewPageProps {
  shipments: Shipment[];
  filters: DashboardFilters;
  onFilterChange: <K extends keyof DashboardFilters>(
    key: K,
    value: DashboardFilters[K]
  ) => void;
  onResetFilters: () => void;
  fxRates: FxRates;
  onOpenAssumptions: () => void;
  withOutliersKpis: KpiSummary;
  withoutOutliersKpis: KpiSummary;
}

export function OverviewPage({
  shipments,
  filters,
  onFilterChange,
  onResetFilters,
  fxRates,
  onOpenAssumptions,
  withOutliersKpis,
  withoutOutliersKpis,
}: OverviewPageProps) {
  const [salespersonSort, setSalespersonSort] = useState<'revenue' | 'gp'>('revenue');
  const [exceptionCategory, setExceptionCategory] = useState<ExceptionCategory>('ALL');

  const filterOptions = useMemo(() => getFilterOptions(shipments), [shipments]);

  const filtered = useMemo(
    () => filterShipments(shipments, filters),
    [shipments, filters]
  );

  const kpis = useMemo(
    () => computeKpis(filtered, fxRates, filters.asOfDate),
    [filtered, fxRates, filters.asOfDate]
  );

  const zoneMetrics = useMemo(
    () => computeZoneMetrics(filtered, fxRates, filters.asOfDate),
    [filtered, fxRates, filters.asOfDate]
  );

  const branchMetrics = useMemo(
    () => computeBranchMetrics(filtered, fxRates, filters.asOfDate),
    [filtered, fxRates, filters.asOfDate]
  );

  const salespersonMetrics = useMemo(
    () =>
      computeSalespersonMetrics(filtered, fxRates, filters.asOfDate, salespersonSort),
    [filtered, fxRates, filters.asOfDate, salespersonSort]
  );

  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(filtered, fxRates),
    [filtered, fxRates]
  );

  const exceptionRows = useMemo(
    () => buildExceptionRows(filtered, fxRates, filters.asOfDate, exceptionCategory),
    [filtered, fxRates, filters.asOfDate, exceptionCategory]
  );

  const excludedByMonthCount = useMemo(
    () => countExcludedByMonthFilter(shipments, filters),
    [shipments, filters]
  );

  const ambiguousInFilteredTrend = useMemo(
    () => filtered.filter((s) => s.bookingMonth === null).length,
    [filtered]
  );

  const insights = useMemo(
    () =>
      deriveOverviewInsights(
        kpis,
        zoneMetrics,
        branchMetrics,
        salespersonMetrics,
        filters.asOfDate
      ),
    [kpis, zoneMetrics, branchMetrics, salespersonMetrics, filters.asOfDate]
  );

  const outlierCount = withOutliersKpis.outlier10xCount;

  const hasActiveCustomFilters =
    filters.month !== DEFAULT_FILTERS.month ||
    filters.zone !== DEFAULT_FILTERS.zone ||
    filters.branch !== DEFAULT_FILTERS.branch ||
    filters.salesperson !== DEFAULT_FILTERS.salesperson ||
    filters.mode !== DEFAULT_FILTERS.mode ||
    filters.direction !== DEFAULT_FILTERS.direction ||
    filters.status !== DEFAULT_FILTERS.status;

  const jumpToException = (cat: ExceptionCategory) => {
    setExceptionCategory(cat);
    const el = document.getElementById('exceptions-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
    }
  };

  return (
    <div className="space-y-5">
      {/* Compact Data-Trust & Outlier Awareness Ribbon */}
      <div
        className={`flex flex-col gap-3 rounded-xl border px-4 py-3 text-xs md:flex-row md:items-center md:justify-between ${
          outlierCount === 0 || filters.excludeOutliers10x
            ? 'border-slate-200 bg-white text-slate-800'
            : 'border-amber-200/90 bg-amber-50/75 text-amber-950'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {outlierCount === 0 || filters.excludeOutliers10x ? (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold">
              <span>
                {outlierCount === 0
                  ? 'No suspected 10× financial outliers in current selection'
                  : filters.excludeOutliers10x
                    ? `Sensitivity mode active: ${pluralize(outlierCount, 'suspected 10× outlier')} excluded`
                    : `${pluralize(outlierCount, 'suspected 10× financial outlier')} included unmodified`}
              </span>
              <Badge variant={outlierCount === 0 || filters.excludeOutliers10x ? 'navy' : 'amber'}>
                Indicative FX: USD ₹{fxRates.USD.toFixed(2)} · AED ₹{fxRates.AED.toFixed(2)}
              </Badge>
              <Badge variant="outline" className="bg-white/80">
                As of {filters.asOfDate}
              </Badge>
            </div>
            <p
              className={`text-[11px] leading-relaxed tabular-nums ${
                outlierCount === 0 || filters.excludeOutliers10x
                  ? 'text-slate-600'
                  : 'text-amber-900/85'
              }`}
            >
              Active scope: Booked, In transit &amp; Delivered (Cancelled excluded by default).
              {outlierCount > 0 && (
                <>
                  {' '}With outliers: <strong>{formatInrCompact(withOutliersKpis.grossProfitInr)}</strong> GP (
                  {formatPercent(withOutliersKpis.gpPct)}) · Without outliers:{' '}
                  <strong>{formatInrCompact(withoutOutliersKpis.grossProfitInr)}</strong> GP (
                  {formatPercent(withoutOutliersKpis.gpPct)}).
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {outlierCount > 0 && (
            <Button
              variant="amber"
              size="sm"
              onClick={() => onFilterChange('excludeOutliers10x', !filters.excludeOutliers10x)}
            >
              {filters.excludeOutliers10x ? 'Include 10× Outliers' : 'Exclude 10× Outliers'}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="bg-white"
            onClick={onOpenAssumptions}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            FX &amp; Snapshot
          </Button>
        </div>
      </div>

      {/* Filters */}
      <FilterBar
        filters={filters}
        options={filterOptions}
        onChange={onFilterChange}
        onReset={onResetFilters}
        excludedByMonthCount={excludedByMonthCount}
        hasActiveCustomFilters={hasActiveCustomFilters}
      />

      {/* 5 Executive KPI Cards */}
      <KpiCards
        kpis={kpis}
        excludeOutliers10x={filters.excludeOutliers10x}
        asOfDate={filters.asOfDate}
      />

      {/* Dynamic Executive Highlights */}
      {insights.length > 0 && (
        <section
          aria-label="Key business insights"
          className="rounded-xl border border-slate-200/90 bg-white p-4"
        >
          <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <Lightbulb className="h-3.5 w-3.5 text-teal-700" />
            Key Insights from Current Selection
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {insights.map((ins) => (
              <div
                key={ins.id}
                className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5"
              >
                <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  {ins.label}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-700 tabular-nums">
                  {ins.message}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Compact Actionable Exception Summary */}
      <section
        aria-label="Actionable exception summary"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <button
          type="button"
          onClick={() => jumpToException('negative_margin')}
          className="group flex items-center justify-between gap-3 rounded-xl border border-rose-200/80 bg-white px-4 py-3 text-left transition-colors hover:border-rose-300 hover:bg-rose-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-rose-50 p-2 text-rose-700">
              <TrendingDown className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Negative-Margin Jobs
              </div>
              <div className="text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                {kpis.negativeMarginCount}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700 group-hover:translate-x-0.5 transition-transform">
            Review <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => jumpToException('unpaid_over_60d')}
          className="group flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white px-4 py-3 text-left transition-colors hover:border-amber-300 hover:bg-amber-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/40 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-amber-50 p-2 text-amber-700">
              <Clock className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Unpaid &gt;60 Days (as of {filters.asOfDate})
              </div>
              <div className="text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                {kpis.unpaidOver60DaysCount}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 group-hover:translate-x-0.5 transition-transform">
            Review <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => jumpToException('delivered_no_invoice')}
          className="group flex items-center justify-between gap-3 rounded-xl border border-sky-200/80 bg-white px-4 py-3 text-left transition-colors hover:border-sky-300 hover:bg-sky-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/40 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <span className="rounded-lg bg-sky-50 p-2 text-sky-700">
              <FileWarning className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[11px] font-medium text-slate-500">
                Delivered Without Invoice
              </div>
              <div className="text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                {kpis.deliveredNoInvoiceCount}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-800 group-hover:translate-x-0.5 transition-transform">
            Review <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </button>
      </section>

      {/* Zone & Branch Comparison */}
      <ZoneBranchView zoneMetrics={zoneMetrics} branchMetrics={branchMetrics} />

      {/* Monthly Trend */}
      <MonthlyTrendChart
        data={monthlyTrend}
        ambiguousExcludedFromTrend={ambiguousInFilteredTrend}
      />

      {/* Salesperson Ranking */}
      <SalespersonRanking
        metrics={salespersonMetrics}
        sortBy={salespersonSort}
        onChangeSort={setSalespersonSort}
      />

      {/* Operational & Data Exceptions */}
      <ExceptionsTable
        rows={exceptionRows}
        category={exceptionCategory}
        onChangeCategory={setExceptionCategory}
        asOfDate={filters.asOfDate}
      />

      {/* Footer Coverage & Calculation Note */}
      <div className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-[11px] leading-relaxed text-slate-500">
        <strong className="text-slate-700">Calculation notes:</strong> Revenue, Cost, and
        Gross Profit are aggregated from exact native currency amounts multiplied by
        configured exchange rates using scaled <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">BigInt</code>{' '}
        arithmetic and rounded once for display (never summing pre-rounded INR values). GP %
        is weighted (Total GP ÷ Total Revenue). Average payment days exclude records with
        unresolved ambiguous payment dates ({kpis.paidJobsExcludedAmbiguous} in current
        selection), and those paid shipments are never classified as unpaid.
      </div>
    </div>
  );
}
