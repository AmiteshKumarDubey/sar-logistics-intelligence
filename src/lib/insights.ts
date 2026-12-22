import { formatInrCompact, formatPercent } from '@/lib/format';
import type { DimensionMetrics, KpiSummary } from '@/types/shipment';

export interface BusinessInsight {
  id: string;
  tone: 'navy' | 'teal' | 'amber' | 'rose';
  label: string;
  message: string;
}

/**
 * Derive concise, strictly data-driven executive insights from the currently
 * filtered metrics. Zero hardcoded numbers; returns [] when selection is empty.
 */
export function deriveOverviewInsights(
  kpis: KpiSummary,
  zoneMetrics: DimensionMetrics[],
  branchMetrics: DimensionMetrics[],
  salespersonMetrics: DimensionMetrics[],
  asOfDate: string
): BusinessInsight[] {
  if (kpis.jobs === 0) {
    return [];
  }

  const insights: BusinessInsight[] = [];

  // 1. Top zone share of revenue
  if (zoneMetrics.length > 0 && kpis.revenueInr > 0) {
    const topZone = zoneMetrics[0];
    const share = (topZone.revenueInr / kpis.revenueInr) * 100;
    insights.push({
      id: 'top-zone',
      tone: 'navy',
      label: zoneMetrics.length === 1 ? 'Selected Zone' : 'Leading Zone',
      message: `${topZone.name} drives ${formatPercent(share, 1)} of revenue (${formatInrCompact(topZone.revenueInr)}) at ${formatPercent(topZone.gpPct, 1)} GP margin.`,
    });
  }

  // 2. Branch margin leader (only meaningful when comparing >=2 branches with revenue)
  const revenueBranches = branchMetrics.filter((b) => b.revenueInr > 0 && b.gpPct !== null);
  if (revenueBranches.length >= 2) {
    const sortedByMargin = [...revenueBranches].sort(
      (a, b) => (b.gpPct ?? -Infinity) - (a.gpPct ?? -Infinity)
    );
    const best = sortedByMargin[0];
    const lowest = sortedByMargin[sortedByMargin.length - 1];
    insights.push({
      id: 'branch-margin',
      tone: 'teal',
      label: 'Branch Margin Spread',
      message: `${best.name} leads margin at ${formatPercent(best.gpPct, 1)}, while ${lowest.name} trails at ${formatPercent(lowest.gpPct, 1)}.`,
    });
  } else if (salespersonMetrics.length > 0 && salespersonMetrics[0].revenueInr > 0) {
    const topRep = salespersonMetrics[0];
    insights.push({
      id: 'top-rep',
      tone: 'teal',
      label: 'Top Salesperson',
      message: `${topRep.name} leads with ${formatInrCompact(topRep.revenueInr)} revenue across ${topRep.jobs} ${topRep.jobs === 1 ? 'job' : 'jobs'}.`,
    });
  }

  // 3. Overdue receivables concentration
  if (kpis.unpaidOver60DaysCount > 0 && kpis.unpaidJobsEligible > 0) {
    const overdueShare = (kpis.unpaidOver60DaysCount / kpis.unpaidJobsEligible) * 100;
    insights.push({
      id: 'ar-overdue',
      tone: 'amber',
      label: 'Receivables Risk',
      message: `${kpis.unpaidOver60DaysCount} of ${kpis.unpaidJobsEligible} unpaid invoiced ${kpis.unpaidJobsEligible === 1 ? 'job is' : 'jobs are'} >60d overdue (${formatPercent(overdueShare, 1)}) as of ${asOfDate}.`,
    });
  } else if (kpis.deliveredNoInvoiceCount > 0) {
    insights.push({
      id: 'billing-gap',
      tone: 'amber',
      label: 'Billing Follow-up',
      message: `${kpis.deliveredNoInvoiceCount} delivered ${kpis.deliveredNoInvoiceCount === 1 ? 'job lacks' : 'jobs lack'} an invoice date.`,
    });
  }

  // 4. Negative margin or billing leakage risk
  if (kpis.negativeMarginCount > 0) {
    insights.push({
      id: 'neg-margin',
      tone: 'rose',
      label: 'Margin Attention',
      message: `${kpis.negativeMarginCount} ${kpis.negativeMarginCount === 1 ? 'job carries' : 'jobs carry'} a negative margin${kpis.deliveredNoInvoiceCount > 0 ? `; ${kpis.deliveredNoInvoiceCount} delivered w/o invoice` : ''}.`,
    });
  }

  return insights.slice(0, 4);
}

/** Simple singular/plural helper for clean UI copy. */
export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? `${count} ${singular}` : `${count} ${plural ?? `${singular}s`}`;
}
