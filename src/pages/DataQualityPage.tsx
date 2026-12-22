import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileWarning,
  Info,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  buildBranchRemediationItems,
  buildDataIssueCatalog,
  computeDynamicReconciliation,
  getFinancialOutliers,
  type IssueClassification,
  type IssueHandling,
} from '@/lib/dataQuality';
import {
  formatInrCompact,
  formatInrExact,
  formatNativeCurrency,
  formatNumber,
  formatPercent,
} from '@/lib/format';
import type { AuditSummary, Currency, FxRates, Shipment } from '@/types/shipment';

interface DataQualityPageProps {
  shipments: Shipment[];
  auditSummary: AuditSummary;
  fxRates: FxRates;
  asOfDate: string;
  onOpenAssumptions: () => void;
}

const HANDLING_BADGE: Record<IssueHandling, 'emerald' | 'navy' | 'amber' | 'sky'> = {
  Fixed: 'emerald',
  Excluded: 'navy',
  Flagged: 'amber',
  Retained: 'sky',
};

const CLASS_BADGE: Record<IssueClassification, 'rose' | 'teal' | 'amber' | 'navy' | 'default'> = {
  'Confirmed Data Error': 'rose',
  'Inferred Correction': 'teal',
  'Unresolved Ambiguity': 'amber',
  'Suspected Anomaly — Needs Verification': 'amber',
  'Business Scope Exclusion': 'navy',
  'Business Exception': 'default',
};

const PRIORITY_BADGE: Record<'Critical' | 'High' | 'Medium', 'rose' | 'amber' | 'default'> = {
  Critical: 'rose',
  High: 'amber',
  Medium: 'default',
};

const CURRENCIES: Currency[] = ['INR', 'USD', 'AED'];

export function DataQualityPage({
  shipments,
  auditSummary,
  fxRates,
  asOfDate,
  onOpenAssumptions,
}: DataQualityPageProps) {
  const [issueFilter, setIssueFilter] = useState<'ALL' | IssueClassification>('ALL');

  const reconciliation = useMemo(
    () => computeDynamicReconciliation(shipments, auditSummary, fxRates),
    [shipments, auditSummary, fxRates]
  );

  const issueCatalog = useMemo(
    () => buildDataIssueCatalog(shipments, auditSummary, asOfDate),
    [shipments, auditSummary, asOfDate]
  );

  const filteredIssues = useMemo(
    () =>
      issueFilter === 'ALL'
        ? issueCatalog
        : issueCatalog.filter((item) => item.classification === issueFilter),
    [issueCatalog, issueFilter]
  );

  const financialOutliers = useMemo(
    () => getFinancialOutliers(shipments, fxRates),
    [shipments, fxRates]
  );

  const remediationItems = useMemo(
    () => buildBranchRemediationItems(shipments, auditSummary),
    [shipments, auditSummary]
  );

  const ambigBookingCount = useMemo(
    () => shipments.filter((s) => s.bookingDateStatus === 'ambiguous').length,
    [shipments]
  );
  const ambigPaymentCount = useMemo(
    () => shipments.filter((s) => s.paymentDateStatus === 'ambiguous').length,
    [shipments]
  );
  const ambigTotalCount = useMemo(
    () => shipments.filter((s) => s.flags.includes('ambiguous_date')).length,
    [shipments]
  );

  const isCustomFx =
    fxRates.USD !== auditSummary.assumptions.fxRates.USD ||
    fxRates.AED !== auditSummary.assumptions.fxRates.AED;

  const formatDelta = (value: number) => {
    const sign = value > 0 ? '+' : '';
    return `${sign}${formatInrExact(value)}`;
  };

  return (
    <div className="space-y-5">
      {/* Top FX & Governance Context Strip */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-700 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0f2942]" />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
              <span>Live FX-Synchronized Audit Reconciliation</span>
              <Badge variant={isCustomFx ? 'amber' : 'navy'}>
                USD ₹{fxRates.USD.toFixed(2)} · AED ₹{fxRates.AED.toFixed(2)}
                {isCustomFx ? ' (Custom)' : ' (Indicative Default)'}
              </Badge>
              <Badge variant="outline">As of {asOfDate}</Badge>
            </div>
            <p className="text-[11px] text-slate-500">
              All totals are recalculated from exact native amounts using scaled BigInt
              arithmetic (never summing pre-rounded INR values). Exchange rates are
              configurable indicative assumptions, not verified historical spot rates.
            </p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={onOpenAssumptions} className="shrink-0">
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Adjust FX &amp; Snapshot
        </Button>
      </div>

      {/* Quick-jump section navigation */}
      <nav
        aria-label="Data quality sections"
        className="flex flex-wrap items-center gap-1.5"
      >
        {[
          { id: 'dq-summary', label: 'Summary' },
          { id: 'dq-reconciliation', label: 'Reconciliation' },
          { id: 'dq-issues', label: 'Issues Catalog' },
          { id: 'dq-anomalies', label: '10× Anomalies' },
          { id: 'dq-actions', label: 'Remediation' },
          { id: 'dq-governance', label: 'Governance' },
        ].map((sec) => (
          <a
            key={sec.id}
            href={`#${sec.id}`}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-[#0f2942]/30 hover:text-[#0f2942] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30"
          >
            {sec.label}
          </a>
        ))}
      </nav>

      {/* 1. Data Quality Summary Cards */}
      <section id="dq-summary" aria-label="Data quality summary metrics" className="scroll-mt-20 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Raw Records
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(reconciliation.raw.jobs)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Source workbook rows
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Unique Jobs
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatNumber(reconciliation.deduplicated.jobs)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Distinct job_no records
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Duplicates Removed
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-[#0f2942] tabular-nums">
            {formatNumber(auditSummary.issues.exactDuplicatesDropped.count)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Exact matches ({auditSummary.issues.exactDuplicatesDropped.conflictingDuplicates} conflicts)
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Active Jobs
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-teal-700 tabular-nums">
            {formatNumber(reconciliation.active.jobs)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Excl. {formatNumber(reconciliation.cancelledExcluded.jobs)} cancelled
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Ambiguous Dates
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-amber-700 tabular-nums">
            {formatNumber(ambigTotalCount)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {ambigBookingCount} booking · {ambigPaymentCount} payment
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            10× Outliers
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight text-rose-700 tabular-nums">
            {formatNumber(financialOutliers.length)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Retained unmodified
          </div>
        </Card>
      </section>

      <p className="text-[11px] text-slate-500">
        <strong>Note on overlapping counts:</strong> Raw rows (1,530) minus exact duplicates
        removed (30) equals unique shipment jobs (1,500). Individual issue counts below
        overlap — a single job can carry multiple flags (for example, both an inferred date
        swap and a negative margin).
      </p>

      {/* 2. Financial Reconciliation (Consolidated INR + Currency-Separated) */}
      <Card id="dq-reconciliation" className="scroll-mt-20">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <Database className="h-4 w-4 text-[#0f2942]" />
              Financial Reconciliation (Before vs After Cleaning)
            </CardTitle>
            <CardDescription>
              Consolidated INR at USD ₹{fxRates.USD.toFixed(2)}, AED ₹{fxRates.AED.toFixed(2)}{' '}
              · weighted GP% = Total GP ÷ Total Revenue
            </CardDescription>
          </div>
          <Badge variant="outline">Exact BigInt aggregation</Badge>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="overflow-x-auto rounded-lg border border-slate-200/80">
            <table className="w-full min-w-[1060px] text-xs tabular-nums">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left whitespace-nowrap">Reconciliation Stage</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Records</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Revenue (INR)</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Δ Rev (INR)</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Cost (INR)</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">GP (INR)</th>
                  <th className="px-2.5 py-2.5 text-right whitespace-nowrap">GP %</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Δ GP (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">Raw Source Records</div>
                    <div className="text-[10px] text-slate-500">All workbook rows incl. duplicates &amp; cancelled</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatNumber(reconciliation.raw.jobs)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium whitespace-nowrap">{formatInrExact(reconciliation.raw.revenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right text-slate-400 whitespace-nowrap">—</td>
                  <td className="px-2.5 py-2.5 text-right text-slate-600 whitespace-nowrap">{formatInrExact(reconciliation.raw.costInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-teal-700 whitespace-nowrap">{formatInrExact(reconciliation.raw.grossProfitInr)}</td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatPercent(reconciliation.raw.gpPct)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-400 whitespace-nowrap">—</td>
                </tr>

                <tr className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">Deduplicated Unique Jobs</div>
                    <div className="text-[10px] text-slate-500">After removing {reconciliation.duplicatesRemoved.jobs} exact duplicate rows</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatNumber(reconciliation.deduplicated.jobs)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium whitespace-nowrap">{formatInrExact(reconciliation.deduplicated.revenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-slate-700 whitespace-nowrap">{formatDelta(reconciliation.deltas.dedupVsRawRevenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right text-slate-600 whitespace-nowrap">{formatInrExact(reconciliation.deduplicated.costInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-teal-700 whitespace-nowrap">{formatInrExact(reconciliation.deduplicated.grossProfitInr)}</td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatPercent(reconciliation.deduplicated.gpPct)}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-slate-700 whitespace-nowrap">{formatDelta(reconciliation.deltas.dedupVsRawGpInr)}</td>
                </tr>

                <tr className="bg-teal-50/40 hover:bg-teal-50/70">
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">Active Business Scope</div>
                    <div className="text-[10px] text-slate-600">Booked, In transit &amp; Delivered (excl. {reconciliation.cancelledExcluded.jobs} cancelled)</div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">{formatNumber(reconciliation.active.jobs)}</td>
                  <td className="px-2.5 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">{formatInrExact(reconciliation.active.revenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-slate-700 whitespace-nowrap">{formatDelta(reconciliation.deltas.activeVsDedupRevenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right text-slate-700 whitespace-nowrap">{formatInrExact(reconciliation.active.costInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-semibold text-teal-800 whitespace-nowrap">{formatInrExact(reconciliation.active.grossProfitInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-semibold whitespace-nowrap">{formatPercent(reconciliation.active.gpPct)}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-slate-700 whitespace-nowrap">{formatDelta(reconciliation.deltas.activeVsDedupGpInr)}</td>
                </tr>

                <tr className="bg-amber-50/40 hover:bg-amber-50/70">
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-medium text-amber-950">
                      <span>Sensitivity Only (Excl. 10× Outliers)</span>
                      <Badge variant="amber">Hypothetical</Badge>
                    </div>
                    <div className="text-[10px] text-amber-900/80">
                      Not an accounting correction — shown only to quantify outlier impact
                    </div>
                  </td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatNumber(reconciliation.sensitivityWithoutOutliers.jobs)}</td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatInrExact(reconciliation.sensitivityWithoutOutliers.revenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-amber-900 whitespace-nowrap">{formatDelta(reconciliation.deltas.exclOutliersVsActiveRevenueInr)}</td>
                  <td className="px-2.5 py-2.5 text-right text-slate-600 whitespace-nowrap">{formatInrExact(reconciliation.sensitivityWithoutOutliers.costInr)}</td>
                  <td className="px-2.5 py-2.5 text-right font-medium text-teal-800 whitespace-nowrap">{formatInrExact(reconciliation.sensitivityWithoutOutliers.grossProfitInr)}</td>
                  <td className="px-2.5 py-2.5 text-right whitespace-nowrap">{formatPercent(reconciliation.sensitivityWithoutOutliers.gpPct)}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-amber-900 whitespace-nowrap">{formatDelta(reconciliation.deltas.exclOutliersVsActiveGpInr)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Currency-Separated Native Reconciliation */}
          <div>
            <h4 className="mb-2 text-xs font-semibold text-slate-800">
              Currency-Separated Native Totals (Never Mixed Across Currencies)
            </h4>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              {CURRENCIES.map((cur) => {
                const rawC = reconciliation.raw.byCurrency?.[cur];
                const dedupC = reconciliation.deduplicated.byCurrency?.[cur];
                const activeC = reconciliation.active.byCurrency?.[cur];
                return (
                  <div
                    key={cur}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50/40"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2">
                      <span className="text-xs font-semibold text-slate-900">{cur} Native</span>
                      <Badge variant="outline">FX: ×{fxRates[cur].toFixed(cur === 'INR' ? 0 : 2)}</Badge>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[300px] text-[11px] tabular-nums">
                        <thead className="border-b border-slate-100 text-[9px] font-semibold text-slate-500 uppercase">
                          <tr>
                            <th className="px-2.5 py-1.5 text-left whitespace-nowrap">Stage</th>
                            <th className="px-2 py-1.5 text-right whitespace-nowrap">Jobs</th>
                            <th className="px-2 py-1.5 text-right whitespace-nowrap">Revenue</th>
                            <th className="px-2.5 py-1.5 text-right whitespace-nowrap">GP (%)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {[
                            { label: 'Raw', row: rawC },
                            { label: 'Dedup', row: dedupC },
                            { label: 'Active', row: activeC },
                          ].map(({ label, row }) => (
                            <tr key={label}>
                              <td className="px-2.5 py-1.5 font-medium text-slate-700 whitespace-nowrap">{label}</td>
                              <td className="px-2 py-1.5 text-right text-slate-600 whitespace-nowrap">{row?.jobs ?? 0}</td>
                              <td className="px-2 py-1.5 text-right text-slate-900 whitespace-nowrap">
                                {row ? formatNativeCurrency(row.revenue, cur) : '—'}
                              </td>
                              <td className="px-2.5 py-1.5 text-right text-teal-700 whitespace-nowrap">
                                {row ? `${formatNativeCurrency(row.grossProfit, cur)} (${formatPercent(row.gpPct, 1)})` : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 3. Data Issues Catalog */}
      <Card id="dq-issues" className="scroll-mt-20">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-teal-700" />
                Complete Data Issues Report
              </CardTitle>
              <CardDescription>
                Separating confirmed data errors, inferred date corrections, unresolved ambiguities, and legitimate business exceptions
              </CardDescription>
            </div>
            <Badge variant="outline">{filteredIssues.length} categories shown</Badge>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                'ALL',
                'Confirmed Data Error',
                'Inferred Correction',
                'Unresolved Ambiguity',
                'Suspected Anomaly — Needs Verification',
                'Business Scope Exclusion',
                'Business Exception',
              ] as const
            ).map((cat) => {
              const active = issueFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setIssueFilter(cat)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
                    active
                      ? 'border-[#0f2942] bg-[#0f2942] text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {cat === 'ALL' ? 'All Issues' : cat}
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200/80">
            <table className="w-full min-w-[980px] text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left">Issue &amp; Description</th>
                  <th className="px-2.5 py-2.5 text-left">Affected Count</th>
                  <th className="px-2.5 py-2.5 text-left">Examples &amp; Original → Normalized</th>
                  <th className="px-2.5 py-2.5 text-left">Handling</th>
                  <th className="px-3 py-2.5 text-left">Decision Rationale &amp; Reporting Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {filteredIssues.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="max-w-[230px] px-3 py-3">
                      <div className="font-semibold text-slate-900">{item.title}</div>
                      <div className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        {item.description}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 font-medium text-slate-800 whitespace-nowrap tabular-nums">
                      {item.countLabel}
                    </td>
                    <td className="max-w-[230px] px-2.5 py-3">
                      <div className="flex flex-wrap gap-1">
                        {item.examples.map((jno) => (
                          <code
                            key={jno}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                          >
                            {jno}
                          </code>
                        ))}
                      </div>
                      <div className="mt-1.5 text-[10px] leading-snug text-slate-500">
                        {item.originalVsNormalized}
                      </div>
                    </td>
                    <td className="px-2.5 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge variant={HANDLING_BADGE[item.handling]}>{item.handling}</Badge>
                        <Badge variant={CLASS_BADGE[item.classification]}>
                          {item.classification}
                        </Badge>
                      </div>
                    </td>
                    <td className="max-w-[280px] px-3 py-3 text-[11px] leading-relaxed text-slate-600">
                      <div>{item.decisionExplanation}</div>
                      <div className="mt-1 text-slate-500">
                        <strong className="text-slate-700">Impact:</strong> {item.reportingImpact}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 4. Financial Anomaly Analysis (All 9 Suspected 10x Outliers) */}
      <Card id="dq-anomalies" className="scroll-mt-20">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Financial Anomaly Analysis ({financialOutliers.length} Suspected 10× Outliers)
            </CardTitle>
            <CardDescription>
              All normal shipments in INR, USD &amp; AED have revenue/cost ≤ 1.35×. These 9 INR records exceed the outlier threshold (either revenue/cost &gt; 2.0 or cost/revenue &gt; 2.0) and are retained unmodified pending invoice verification.
            </CardDescription>
          </div>
          <Badge variant="amber">Originals preserved</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs tabular-nums">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Active Incl. Outliers</div>
              <div className="mt-1 font-bold text-slate-900">
                {formatInrCompact(reconciliation.active.revenueInr)} Rev ·{' '}
                {formatInrCompact(reconciliation.active.grossProfitInr)} GP
              </div>
              <div className="text-[11px] text-slate-600">
                GP Margin: <strong>{formatPercent(reconciliation.active.gpPct)}</strong>
              </div>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-xs tabular-nums">
              <div className="text-[10px] font-semibold text-amber-800 uppercase">Hypothetical Excl. Outliers</div>
              <div className="mt-1 font-bold text-slate-900">
                {formatInrCompact(reconciliation.sensitivityWithoutOutliers.revenueInr)} Rev ·{' '}
                {formatInrCompact(reconciliation.sensitivityWithoutOutliers.grossProfitInr)} GP
              </div>
              <div className="text-[11px] text-amber-900">
                GP Margin: <strong>{formatPercent(reconciliation.sensitivityWithoutOutliers.gpPct)}</strong>
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs tabular-nums">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">Sensitivity Swing (9 Jobs)</div>
              <div className="mt-1 font-bold text-slate-900">
                {formatDelta(reconciliation.deltas.exclOutliersVsActiveGpInr)} GP
              </div>
              <div className="text-[11px] text-slate-500">
                Shown for review only — not corrected accounting totals
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200/80">
            <table className="w-full min-w-[820px] text-xs tabular-nums">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left">Job #</th>
                  <th className="px-2.5 py-2.5 text-left">Branch (Zone)</th>
                  <th className="px-2.5 py-2.5 text-left">Anomaly Type</th>
                  <th className="px-2.5 py-2.5 text-right">Native Revenue</th>
                  <th className="px-2.5 py-2.5 text-right">Native Cost</th>
                  <th className="px-2.5 py-2.5 text-right">Revenue (INR)</th>
                  <th className="px-2.5 py-2.5 text-right">GP (INR)</th>
                  <th className="px-3 py-2.5 text-right">GP %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {financialOutliers.map((o) => {
                  const s = o.shipment;
                  const isRevTypo = o.outlierType === 'suspected_10x_revenue_typo';
                  return (
                    <tr key={s.jobNo} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {s.jobNo}
                        <span className="block text-[10px] font-normal text-slate-400">
                          {s.mode} · {s.status}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-slate-700">
                        {s.branch} <span className="text-slate-400">({s.zone})</span>
                      </td>
                      <td className="px-2.5 py-2">
                        <Badge variant={isRevTypo ? 'amber' : 'rose'}>
                          {isRevTypo ? '10× Rev' : '10× Cost'} · {o.ratioLabel}
                        </Badge>
                      </td>
                      <td className="px-2.5 py-2 text-right text-slate-600 whitespace-nowrap">
                        {formatNativeCurrency(s.revenue, s.currency)} ({s.currency})
                      </td>
                      <td className="px-2.5 py-2 text-right text-slate-600 whitespace-nowrap">
                        {formatNativeCurrency(s.cost, s.currency)} ({s.currency})
                      </td>
                      <td className="px-2.5 py-2 text-right font-medium text-slate-900 whitespace-nowrap">
                        {formatInrExact(o.revenueInr)}
                      </td>
                      <td className={`px-2.5 py-2 text-right font-medium whitespace-nowrap ${o.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}`}>
                        {formatInrExact(o.grossProfitInr)}
                      </td>
                      <td className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${o.gpPct !== null && o.gpPct < 0 ? 'text-rose-700' : 'text-slate-800'}`}>
                        {formatPercent(o.gpPct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 5. Branch-Level Action Items */}
      <Card id="dq-actions" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <ClipboardCheck className="h-4 w-4 text-[#0f2942]" />
            Branch-Level Remediation Action Items
          </CardTitle>
          <CardDescription>
            Recommended actions for branch and IT owners — all remain Open pending source-record verification
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200/80">
            <table className="w-full min-w-[860px] text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-3 py-2.5 text-left">Issue</th>
                  <th className="px-2.5 py-2.5 text-left">Affected</th>
                  <th className="px-2.5 py-2.5 text-left">Example Jobs</th>
                  <th className="px-2.5 py-2.5 text-left">Recommended Source Action</th>
                  <th className="px-2.5 py-2.5 text-left">Owner</th>
                  <th className="px-2.5 py-2.5 text-left">Priority</th>
                  <th className="px-3 py-2.5 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {remediationItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{item.issue}</td>
                    <td className="px-2.5 py-2.5 text-slate-600 whitespace-nowrap tabular-nums">{item.affectedCount}</td>
                    <td className="px-2.5 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {item.exampleJobs.map((j) => (
                          <code key={j} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700">
                            {j}
                          </code>
                        ))}
                      </div>
                    </td>
                    <td className="max-w-[280px] px-2.5 py-2.5 text-[11px] leading-relaxed text-slate-600">
                      {item.recommendedAction}
                    </td>
                    <td className="px-2.5 py-2.5 text-slate-700 whitespace-nowrap">{item.owner}</td>
                    <td className="px-2.5 py-2.5">
                      <Badge variant={PRIORITY_BADGE[item.priority]}>{item.priority}</Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className="text-slate-600">{item.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 6. Data Governance & Assumptions */}
      <Card id="dq-governance" className="scroll-mt-20">
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            <FileWarning className="h-4 w-4 text-slate-700" />
            Data Governance &amp; Reporting Assumptions
          </CardTitle>
          <CardDescription>
            Documented controls ensuring auditability, repeatability, and privacy
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {[
              {
                title: 'Indicative Exchange Rates',
                body: `Default consolidation uses INR = 1, USD = ₹${auditSummary.assumptions.fxRates.USD.toFixed(2)}, AED = ₹${auditSummary.assumptions.fxRates.AED.toFixed(2)}. These are configurable indicative reporting assumptions, not verified historical booking-date spot rates.`,
              },
              {
                title: 'Cancellation Policy',
                body: `${reconciliation.cancelledExcluded.jobs} Cancelled shipments (${reconciliation.cancelledNonZeroOnly.jobs} non-zero) are excluded from default active-business KPIs. Users can inspect them via the Status filter on Overview.`,
              },
              {
                title: 'Date Normalization & Ambiguity',
                body: 'Mixed Excel serial dates (US-locale M/D swap) and DD/MM/YYYY text are resolved jointly via chronology constraints. Unresolved serial dates stay null with preserved raw values and candidate arrays.',
              },
              {
                title: 'Financial Rounding Policy',
                body: 'Totals accumulate exact native amounts × FX rates using Python Decimal (ETL) and scaled BigInt (browser), rounding once (ROUND_HALF_UP, 2dp) for display to avoid cumulative paise drift.',
              },
              {
                title: 'Customer Pseudonymization',
                body: `All ${auditSummary.meta.uniqueCustomerCount} customer names are mapped to codes (CUST-001 to CUST-080) to avoid shipping raw names in the static bundle. Note: pseudonymization alone does not guarantee confidentiality because job numbers, lanes, dates, and financial amounts remain present.`,
              },
              {
                title: 'Source Workbook Preservation',
                body: `Original workbook remains strictly read-only and gitignored (SHA-256: ${auditSummary.meta.sourceSha256.slice(0, 12)}…). Derived JSON is regenerated reproducibly by pipeline/clean_shipments.py.`,
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                  {card.title}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                  {card.body}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-500">
            <span>
              Original CSV date-format proportions (~96.4% DMY / ~3.6% ISO) are inferred from
              workbook XML patterns, not independently confirmed against an un-imported CSV.
            </span>
            <span className="hidden items-center gap-1 font-medium text-[#0f2942] sm:inline-flex">
              Source intact <ArrowRight className="h-3 w-3" /> {auditSummary.meta.sourceSheet}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
