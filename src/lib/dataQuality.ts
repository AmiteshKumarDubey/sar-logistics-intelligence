import { getDaysUnpaid, getRate, isOutlier10x } from '@/lib/analytics';
import {
  computeWeightedGpPct,
  multiplyAmountByRate,
  productScaledToNumber2,
} from '@/lib/money';
import type {
  AuditSummary,
  Currency,
  CurrencyBreakdownRow,
  FxRates,
  ReconciliationStage,
  Shipment,
} from '@/types/shipment';

interface MoneyItem {
  currency: Currency;
  revenue: number;
  cost: number;
}

const CURRENCIES: Currency[] = ['INR', 'USD', 'AED'];

function aggregateStage(items: MoneyItem[], fxRates: FxRates): ReconciliationStage {
  let revScaled = 0n;
  let costScaled = 0n;

  const byCur: Record<Currency, { jobs: number; revCents: bigint; costCents: bigint }> = {
    INR: { jobs: 0, revCents: 0n, costCents: 0n },
    USD: { jobs: 0, revCents: 0n, costCents: 0n },
    AED: { jobs: 0, revCents: 0n, costCents: 0n },
  };

  for (const item of items) {
    const rate = getRate(item.currency, fxRates);
    revScaled += multiplyAmountByRate(item.revenue, rate);
    costScaled += multiplyAmountByRate(item.cost, rate);

    const bucket = byCur[item.currency];
    bucket.jobs += 1;
    bucket.revCents += multiplyAmountByRate(item.revenue, 1) / 10_000n;
    bucket.costCents += multiplyAmountByRate(item.cost, 1) / 10_000n;
  }

  const gpScaled = revScaled - costScaled;
  const byCurrency: Partial<Record<Currency, CurrencyBreakdownRow>> = {};
  for (const cur of CURRENCIES) {
    const b = byCur[cur];
    if (b.jobs === 0) continue;
    const gpCents = b.revCents - b.costCents;
    byCurrency[cur] = {
      jobs: b.jobs,
      revenue: Number(b.revCents) / 100,
      cost: Number(b.costCents) / 100,
      grossProfit: Number(gpCents) / 100,
      gpPct: computeWeightedGpPct(gpCents, b.revCents),
    };
  }

  return {
    jobs: items.length,
    revenueInr: productScaledToNumber2(revScaled),
    costInr: productScaledToNumber2(costScaled),
    grossProfitInr: productScaledToNumber2(gpScaled),
    gpPct: computeWeightedGpPct(gpScaled, revScaled),
    byCurrency,
  };
}

export interface DynamicReconciliation {
  raw: ReconciliationStage;
  deduplicated: ReconciliationStage;
  duplicatesRemoved: ReconciliationStage;
  cancelledExcluded: ReconciliationStage;
  cancelledNonZeroOnly: ReconciliationStage;
  active: ReconciliationStage;
  sensitivityWithoutOutliers: ReconciliationStage;
  outliersOnly: ReconciliationStage;
  deltas: {
    dedupVsRawRevenueInr: number;
    dedupVsRawGpInr: number;
    activeVsDedupRevenueInr: number;
    activeVsDedupGpInr: number;
    exclOutliersVsActiveRevenueInr: number;
    exclOutliersVsActiveGpInr: number;
  };
}

/**
 * Recompute every reconciliation stage directly from native currency amounts
 * and the currently configured FX rates using exact BigInt scaled arithmetic.
 */
export function computeDynamicReconciliation(
  shipments: Shipment[],
  auditSummary: AuditSummary,
  fxRates: FxRates
): DynamicReconciliation {
  const dropped = auditSummary.issues.exactDuplicatesDropped.allDropped;
  const rawItems: MoneyItem[] = [...shipments, ...dropped];
  const activeItems = shipments.filter((s) => s.status !== 'Cancelled');
  const cancelledItems = shipments.filter((s) => s.status === 'Cancelled');
  const cancelledNonZero = cancelledItems.filter((s) => s.revenue !== 0 || s.cost !== 0);
  const outliersOnlyItems = activeItems.filter(isOutlier10x);
  const withoutOutliersItems = activeItems.filter((s) => !isOutlier10x(s));

  const raw = aggregateStage(rawItems, fxRates);
  const deduplicated = aggregateStage(shipments, fxRates);
  const duplicatesRemoved = aggregateStage(dropped, fxRates);
  const cancelledExcluded = aggregateStage(cancelledItems, fxRates);
  const cancelledNonZeroOnly = aggregateStage(cancelledNonZero, fxRates);
  const active = aggregateStage(activeItems, fxRates);
  const sensitivityWithoutOutliers = aggregateStage(withoutOutliersItems, fxRates);
  const outliersOnly = aggregateStage(outliersOnlyItems, fxRates);

  const delta = (a: number, b: number) => Math.round((a - b) * 100) / 100;

  return {
    raw,
    deduplicated,
    duplicatesRemoved,
    cancelledExcluded,
    cancelledNonZeroOnly,
    active,
    sensitivityWithoutOutliers,
    outliersOnly,
    deltas: {
      dedupVsRawRevenueInr: delta(deduplicated.revenueInr, raw.revenueInr),
      dedupVsRawGpInr: delta(deduplicated.grossProfitInr, raw.grossProfitInr),
      activeVsDedupRevenueInr: delta(active.revenueInr, deduplicated.revenueInr),
      activeVsDedupGpInr: delta(active.grossProfitInr, deduplicated.grossProfitInr),
      exclOutliersVsActiveRevenueInr: delta(
        sensitivityWithoutOutliers.revenueInr,
        active.revenueInr
      ),
      exclOutliersVsActiveGpInr: delta(
        sensitivityWithoutOutliers.grossProfitInr,
        active.grossProfitInr
      ),
    },
  };
}

export interface FinancialOutlierRow {
  shipment: Shipment;
  outlierType: 'suspected_10x_revenue_typo' | 'suspected_10x_cost_typo';
  ratioLabel: string;
  ratioValue: number;
  revenueInr: number;
  costInr: number;
  grossProfitInr: number;
  gpPct: number | null;
}

/** Return all flagged suspected 10x outliers (original values untouched). */
export function getFinancialOutliers(
  shipments: Shipment[],
  fxRates: FxRates
): FinancialOutlierRow[] {
  const rows: FinancialOutlierRow[] = [];

  for (const s of shipments) {
    const isRev = s.flags.includes('suspected_10x_revenue_typo');
    const isCost = s.flags.includes('suspected_10x_cost_typo');
    if (!isRev && !isCost) continue;

    const rate = getRate(s.currency, fxRates);
    const rScaled = multiplyAmountByRate(s.revenue, rate);
    const cScaled = multiplyAmountByRate(s.cost, rate);
    const gpScaled = rScaled - cScaled;

    const outlierType = isRev
      ? 'suspected_10x_revenue_typo'
      : 'suspected_10x_cost_typo';
    const ratioValue = isRev
      ? s.cost > 0
        ? s.revenue / s.cost
        : 0
      : s.revenue > 0
        ? s.cost / s.revenue
        : 0;

    rows.push({
      shipment: s,
      outlierType,
      ratioLabel: isRev ? `Rev/Cost ${ratioValue.toFixed(2)}×` : `Cost/Rev ${ratioValue.toFixed(2)}×`,
      ratioValue,
      revenueInr: productScaledToNumber2(rScaled),
      costInr: productScaledToNumber2(cScaled),
      grossProfitInr: productScaledToNumber2(gpScaled),
      gpPct: computeWeightedGpPct(gpScaled, rScaled),
    });
  }

  // Group revenue typos first (descending rev), then cost typos (descending cost)
  return rows.sort((a, b) => {
    if (a.outlierType !== b.outlierType) {
      return a.outlierType === 'suspected_10x_revenue_typo' ? -1 : 1;
    }
    return a.outlierType === 'suspected_10x_revenue_typo'
      ? b.revenueInr - a.revenueInr
      : b.costInr - a.costInr;
  });
}

export type IssueHandling = 'Fixed' | 'Excluded' | 'Flagged' | 'Retained';
export type IssueClassification =
  | 'Confirmed Data Error'
  | 'Inferred Correction'
  | 'Unresolved Ambiguity'
  | 'Suspected Anomaly — Needs Verification'
  | 'Business Scope Exclusion'
  | 'Business Exception';

export interface DataIssueCatalogItem {
  id: string;
  title: string;
  description: string;
  countLabel: string;
  countValue: number;
  examples: string[];
  originalVsNormalized: string;
  handling: IssueHandling;
  classification: IssueClassification;
  decisionExplanation: string;
  reportingImpact: string;
}

/** Build the complete, dynamic catalog of all audited data quality issues. */
export function buildDataIssueCatalog(
  shipments: Shipment[],
  auditSummary: AuditSummary,
  asOfDate: string
): DataIssueCatalogItem[] {
  const dup = auditSummary.issues.exactDuplicatesDropped;
  const spNorm = shipments.filter((s) => s.flags.includes('salesperson_normalized'));
  const zoneMis = shipments.filter((s) => s.flags.includes('branch_zone_mismatch'));
  const swapped = shipments.filter((s) => s.flags.includes('date_swapped_inferred'));
  const ambigBooking = shipments.filter((s) => s.bookingDateStatus === 'ambiguous');
  const ambigPayment = shipments.filter((s) => s.paymentDateStatus === 'ambiguous');
  const ambigAny = shipments.filter((s) => s.flags.includes('ambiguous_date'));
  const invBeforeBook = shipments.filter((s) => s.flags.includes('invoice_before_booking'));
  const cancelledAll = shipments.filter((s) => s.status === 'Cancelled');
  const cancelledNz = cancelledAll.filter((s) => s.revenue !== 0 || s.cost !== 0);
  const delivNoInv = shipments.filter((s) => s.flags.includes('delivered_no_invoice'));
  const inTransitNoInv = shipments.filter((s) => s.flags.includes('in_transit_no_invoice'));
  const paidInTransit = shipments.filter((s) => s.flags.includes('paid_while_in_transit'));
  const negAll = shipments.filter((s) => s.flags.includes('negative_margin'));
  const negModerate = negAll.filter((s) => !s.flags.includes('suspected_10x_cost_typo'));
  const outliersRev = shipments.filter((s) => s.flags.includes('suspected_10x_revenue_typo'));
  const outliersCost = shipments.filter((s) => s.flags.includes('suspected_10x_cost_typo'));
  const nonInr = shipments.filter((s) => s.currency !== 'INR');
  const unpaidOver60 = shipments.filter((s) => {
    const d = getDaysUnpaid(s, asOfDate);
    return d !== null && d > 60;
  });

  const sampleJobs = (list: Shipment[], n = 4) => list.slice(0, n).map((s) => s.jobNo);

  const spPairs = [...new Set(spNorm.map((s) => `"${s.salespersonRaw}" → "${s.salesperson}"`))];
  const zonePairs = [...new Set(zoneMis.map((s) => `${s.branch}: ${s.zoneRaw} → ${s.zone}`))];

  return [
    {
      id: 'exact-duplicates',
      title: 'Exact duplicate job numbers',
      description:
        'Identical 16-column rows appearing twice under the same job_no (0 conflicting duplicates).',
      countLabel: `${dup.count} extra rows`,
      countValue: dup.count,
      examples: dup.examples.slice(0, 5),
      originalVsNormalized: `${shipments.length + dup.count} raw rows → ${shipments.length} unique jobs`,
      handling: 'Excluded',
      classification: 'Confirmed Data Error',
      decisionExplanation:
        'Deduplicated strictly by job_no while verifying full-row identity so pipeline fails fast on conflicting duplicates.',
      reportingImpact:
        'Prevents double-counting revenue, cost, GP, and job volume across 29 INR and 1 AED job.',
    },
    {
      id: 'salesperson-aliases',
      title: 'Inconsistent salesperson names (Mumbai)',
      description:
        'Case, extra-whitespace, and abbreviated variants split Mumbai revenue across 8 strings for 2 people.',
      countLabel: `${spNorm.length} dedup jobs`,
      countValue: spNorm.length,
      examples: sampleJobs(spNorm),
      originalVsNormalized: `${auditSummary.meta.distinctSalespersonsRaw} → ${auditSummary.meta.distinctSalespersonsCanonical} canonical (${spPairs.slice(0, 3).join('; ')})`,
      handling: 'Fixed',
      classification: 'Confirmed Data Error',
      decisionExplanation:
        'Normalized whitespace/casing and applied an explicit audited alias map while preserving salespersonRaw.',
      reportingImpact:
        'Restores accurate leaderboard rankings for Priya Nair and Rahul Sharma.',
    },
    {
      id: 'branch-zone-mismatch',
      title: 'Branch–zone mismatch (Pune → North)',
      description:
        'Pune jobs were mis-tagged as North zone instead of West (no other branch had mismatches).',
      countLabel: `${zoneMis.length} dedup jobs`,
      countValue: zoneMis.length,
      examples: sampleJobs(zoneMis),
      originalVsNormalized: zonePairs.join(', '),
      handling: 'Fixed',
      classification: 'Confirmed Data Error',
      decisionExplanation:
        'Derived canonical zone from BRANCH_ZONE_MAP while preserving zoneRaw and tagging branch_zone_mismatch.',
      reportingImpact:
        'Reallocates misattributed Pune revenue and GP from North back to West Zone.',
    },
    {
      id: 'date-swapped-inferred',
      title: 'Inferred Excel US-locale month/day swaps',
      description:
        'Source workbook mixed DD/MM/YYYY text with Excel serial dates whose month/day were swapped during US-locale import (day ≤ 12).',
      countLabel: `${swapped.length} dedup jobs`,
      countValue: swapped.length,
      examples: sampleJobs(swapped),
      originalVsNormalized: swapped[0]
        ? `${swapped[0].bookingDateRaw} → ${swapped[0].bookingDate}`
        : '—',
      handling: 'Fixed',
      classification: 'Inferred Correction',
      decisionExplanation:
        'Resolved jointly using the Sep–Nov 2026 booking window and baseline invoicing (3–20d) / payment (15–95d) lags; original raw strings preserved.',
      reportingImpact:
        'Eliminates impossible negative payment cycles (0 negative vs 146 raw) and restores realistic avg payment days (~42.15d vs ~14.32d raw).',
    },
    {
      id: 'ambiguous-dates',
      title: 'Unresolved ambiguous Excel serial dates',
      description:
        'Serial dates where both month and day fall in 9..12 (m ≠ d) and chronology leaves >1 valid date candidate.',
      countLabel: `${ambigAny.length} jobs (${ambigBooking.length} booking, ${ambigPayment.length} payment)`,
      countValue: ambigAny.length,
      examples: [...sampleJobs(ambigBooking, 3), ...sampleJobs(ambigPayment, 2)],
      originalVsNormalized: ambigBooking[0]
        ? `${ambigBooking[0].bookingDateRaw} → null (candidates: ${ambigBooking[0].bookingDateCandidates?.join(' / ')})`
        : '—',
      handling: 'Flagged',
      classification: 'Unresolved Ambiguity',
      decisionExplanation:
        'Kept null rather than guessing. Original serial and candidate ISO dates are preserved in derived JSON.',
      reportingImpact:
        `${auditSummary.dateQuality.activeExcludedFromMonthFilter} active jobs excluded from specific Month filters; ${ambigPayment.length} paid jobs excluded from avg payment days (never misclassified as unpaid).`,
    },
    {
      id: 'invoice-before-booking',
      title: 'Invoice date earlier than booking date',
      description:
        'Confirmed chronology errors where invoice_date precedes booking_date (including pure text-vs-text SAR27312).',
      countLabel: `${invBeforeBook.length} dedup jobs`,
      countValue: invBeforeBook.length,
      examples: sampleJobs(invBeforeBook),
      originalVsNormalized: invBeforeBook[0]
        ? `Book ${invBeforeBook[0].bookingDate} / Inv ${invBeforeBook[0].invoiceDate}`
        : '—',
      handling: 'Flagged',
      classification: 'Confirmed Data Error',
      decisionExplanation:
        'Preserved dates unchanged and flagged for billing vs booking verification at the branch.',
      reportingImpact:
        'Zero distortion to payment cycle days (invoice→payment remains valid); visible in Exceptions table.',
    },
    {
      id: 'mixed-currencies',
      title: 'Mixed transaction currencies (INR, USD, AED)',
      description:
        'Shipments are billed in 3 currencies; naive summation produces invalid hybrid totals.',
      countLabel: `${nonInr.length} non-INR jobs`,
      countValue: nonInr.length,
      examples: sampleJobs(nonInr),
      originalVsNormalized: 'Native amounts preserved; INR converted via indicative FX (USD ₹84.00, AED ₹22.90)',
      handling: 'Retained',
      classification: 'Business Exception',
      decisionExplanation:
        'Stored native revenue/cost/currency and aggregated via exact BigInt scaled FX conversion; rates remain user-editable.',
      reportingImpact:
        'Ensures apples-to-apples INR KPIs while keeping USD and AED reconciliations transparent separately.',
    },
    {
      id: 'cancelled-shipments',
      title: 'Cancelled shipments (active scope exclusion)',
      description:
        'All cancelled shipments (105 zero-value + 10 non-zero) are excluded from default active-business KPIs.',
      countLabel: `${cancelledAll.length} total jobs`,
      countValue: cancelledAll.length,
      examples: sampleJobs(cancelledAll),
      originalVsNormalized: 'Excluded from default Active KPIs; selectable via Status filter',
      handling: 'Excluded',
      classification: 'Business Scope Exclusion',
      decisionExplanation:
        'Active reporting covers Booked, In transit, and Delivered shipments; cancelled bookings are excluded by scope policy while remaining viewable via the Status filter.',
      reportingImpact:
        'Keeps active revenue, GP, and job volume aligned with live business activity.',
    },
    {
      id: 'cancelled-nonzero',
      title: 'Non-zero cancelled shipments',
      description:
        'Subset of cancelled jobs carrying non-zero revenue and cost without invoices or payments.',
      countLabel: `${cancelledNz.length} cancelled jobs`,
      countValue: cancelledNz.length,
      examples: sampleJobs(cancelledNz),
      originalVsNormalized: 'Original amounts retained unmodified; excluded from Active KPIs',
      handling: 'Flagged',
      classification: 'Suspected Anomaly — Needs Verification',
      decisionExplanation:
        'Flagged separately for source verification to confirm whether amounts represent stale pre-cancellation estimates or billable cancellation/demurrage fees.',
      reportingImpact:
        'Excluded from default Active KPIs; requires branch confirmation before accounting treatment.',
    },
    {
      id: 'suspected-10x-outliers',
      title: 'Suspected 10× financial outliers',
      description:
        'INR jobs where either revenue/cost > 2.0 or cost/revenue > 2.0 (4 high-revenue, 5 high-cost), far outside the normal ≤1.35× band.',
      countLabel: `${outliersRev.length + outliersCost.length} jobs (${outliersRev.length} rev, ${outliersCost.length} cost)`,
      countValue: outliersRev.length + outliersCost.length,
      examples: [...sampleJobs(outliersRev, 2), ...sampleJobs(outliersCost, 3)],
      originalVsNormalized: 'Original amounts retained unmodified; sensitivity view provided separately',
      handling: 'Retained',
      classification: 'Suspected Anomaly — Needs Verification',
      decisionExplanation:
        'Not assumed to be confirmed data errors until verified against original vendor bills and customer invoices. Never silently divided by 10 or deleted.',
      reportingImpact:
        'Distorts GP margin noticeably (included vs excluded sensitivity shown below).',
    },
    {
      id: 'negative-margin',
      title: 'Moderate negative-margin shipments',
      description:
        'Loss-making jobs with cost/rev between 1.05× and 1.28× (separate from the 5 extreme 10× cost outliers).',
      countLabel: `${negModerate.length} jobs (${negAll.length} incl. 5 extreme)`,
      countValue: negModerate.length,
      examples: sampleJobs(negModerate),
      originalVsNormalized: 'Retained unmodified & surfaced in Exceptions',
      handling: 'Flagged',
      classification: 'Business Exception',
      decisionExplanation:
        'Genuine commercial losses must remain visible in management P&L and exception reviews.',
      reportingImpact:
        'Reduces active GP; flagged for commercial pricing review.',
    },
    {
      id: 'delivered-no-invoice',
      title: 'Delivered / In transit without invoice',
      description:
        'Completed or active shipments missing invoice_date (possible billing leakage).',
      countLabel: `${delivNoInv.length} delivered · ${inTransitNoInv.length} in transit`,
      countValue: delivNoInv.length + inTransitNoInv.length,
      examples: [...sampleJobs(delivNoInv, 3), ...sampleJobs(inTransitNoInv, 2)],
      originalVsNormalized: 'Blank invoice_date preserved as null (never invented)',
      handling: 'Flagged',
      classification: 'Business Exception',
      decisionExplanation:
        'Retained in active totals and flagged for billing follow-up; excluded from AR aging until invoiced.',
      reportingImpact:
        'Represents unbilled revenue exposure requiring prompt finance invoicing.',
    },
    {
      id: 'unpaid-over-60d',
      title: `Invoices unpaid over 60 days (as of ${asOfDate})`,
      description:
        'Invoiced active shipments with blank payment_date exceeding 60 calendar days from invoice_date.',
      countLabel: `${unpaidOver60.length} jobs`,
      countValue: unpaidOver60.length,
      examples: sampleJobs(unpaidOver60),
      originalVsNormalized: `Computed dynamically from resolved invoiceDate vs ${asOfDate}`,
      handling: 'Flagged',
      classification: 'Business Exception',
      decisionExplanation:
        'Only genuinely unpaid jobs (paymentDateStatus === "missing") are aged; ambiguous paid jobs are excluded.',
      reportingImpact:
        'Highlights overdue receivables risk for collections follow-up.',
    },
    {
      id: 'paid-while-in-transit',
      title: 'Paid shipments still marked In transit',
      description:
        'Shipments carrying a payment_date while operational status remains "In transit".',
      countLabel: `${paidInTransit.length} jobs`,
      countValue: paidInTransit.length,
      examples: sampleJobs(paidInTransit),
      originalVsNormalized: 'Status retained as reported; flagged for verification',
      handling: 'Flagged',
      classification: 'Business Exception',
      decisionExplanation:
        'Could reflect legitimate advance payment terms or stale status updates; requires branch confirmation.',
      reportingImpact:
        'No distortion to revenue/GP; included in Exceptions queue for ops cleanup.',
    },
  ];
}

export interface RemediationItem {
  id: string;
  issue: string;
  affectedCount: string;
  exampleJobs: string[];
  recommendedAction: string;
  owner: string;
  priority: 'Critical' | 'High' | 'Medium';
  status: 'Open';
}

export function buildBranchRemediationItems(
  shipments: Shipment[],
  auditSummary: AuditSummary
): RemediationItem[] {
  const ambigCount = shipments.filter((s) => s.flags.includes('ambiguous_date')).length;
  const ambigExamples = shipments
    .filter((s) => s.flags.includes('ambiguous_date'))
    .slice(0, 3)
    .map((s) => s.jobNo);

  const outlierExamples = shipments
    .filter(isOutlier10x)
    .slice(0, 4)
    .map((s) => s.jobNo);

  const spExamples = shipments
    .filter((s) => s.flags.includes('salesperson_normalized'))
    .slice(0, 3)
    .map((s) => s.jobNo);

  const zoneExamples = shipments
    .filter((s) => s.flags.includes('branch_zone_mismatch'))
    .slice(0, 3)
    .map((s) => s.jobNo);

  const delivNoInv = shipments.filter((s) => s.flags.includes('delivered_no_invoice'));
  const cancNz = shipments.filter(
    (s) => s.status === 'Cancelled' && (s.revenue !== 0 || s.cost !== 0)
  );
  const invBeforeBook = shipments.filter((s) => s.flags.includes('invoice_before_booking'));
  const paidInTransit = shipments.filter((s) => s.flags.includes('paid_while_in_transit'));

  return [
    {
      id: 'rem-outliers',
      issue: 'Suspected 10× financial amounts',
      affectedCount: `${shipments.filter(isOutlier10x).length} jobs`,
      exampleJobs: outlierExamples,
      recommendedAction:
        'Verify against original customer invoices & vendor bills; confirm decimal/zero entry errors and issue corrected source entries.',
      owner: 'Branch Finance',
      priority: 'Critical',
      status: 'Open',
    },
    {
      id: 'rem-dates',
      issue: 'Ambiguous & Excel-swapped dates',
      affectedCount: `${ambigCount} unresolved (${auditSummary.issues.flagCountsDedup.date_swapped_inferred ?? 0} inferred)`,
      exampleJobs: ambigExamples,
      recommendedAction:
        'Share original un-imported CSV export; standardize all branch date columns to ISO YYYY-MM-DD.',
      owner: 'IT / ERP Admin',
      priority: 'Critical',
      status: 'Open',
    },
    {
      id: 'rem-no-inv',
      issue: 'Delivered shipments without invoices',
      affectedCount: `${delivNoInv.length} jobs`,
      exampleJobs: delivNoInv.slice(0, 3).map((s) => s.jobNo),
      recommendedAction:
        'Confirm delivery proof and raise missing customer invoices immediately to prevent revenue leakage.',
      owner: 'Branch Billing / Finance',
      priority: 'High',
      status: 'Open',
    },
    {
      id: 'rem-canc-nz',
      issue: 'Cancelled shipments with non-zero financials',
      affectedCount: `${cancNz.length} jobs`,
      exampleJobs: cancNz.slice(0, 3).map((s) => s.jobNo),
      recommendedAction:
        'Confirm whether amounts are stale estimates (zero out) or billable cancellation/demurrage fees (reclassify).',
      owner: 'Branch Ops & Finance',
      priority: 'High',
      status: 'Open',
    },
    {
      id: 'rem-inv-book',
      issue: 'Invoice date earlier than booking date',
      affectedCount: `${invBeforeBook.length} jobs`,
      exampleJobs: invBeforeBook.slice(0, 3).map((s) => s.jobNo),
      recommendedAction:
        'Validate booking and invoice dates against ERP timestamps and correct inverted entries.',
      owner: 'Branch Billing / Ops',
      priority: 'Medium',
      status: 'Open',
    },
    {
      id: 'rem-sp',
      issue: 'Incorrect salesperson aliases (Mumbai)',
      affectedCount: `${shipments.filter((s) => s.flags.includes('salesperson_normalized')).length} jobs`,
      exampleJobs: spExamples,
      recommendedAction:
        'Replace free-text salesperson fields with locked dropdown / employee ID lookup in branch sheets.',
      owner: 'Branch Sales Ops',
      priority: 'Medium',
      status: 'Open',
    },
    {
      id: 'rem-zone',
      issue: 'Branch–zone mismatch (Pune labeled North)',
      affectedCount: `${shipments.filter((s) => s.flags.includes('branch_zone_mismatch')).length} jobs`,
      exampleJobs: zoneExamples,
      recommendedAction:
        'Lock zone as an automated lookup derived from branch master data; remove manual override.',
      owner: 'IT / ERP Admin',
      priority: 'Medium',
      status: 'Open',
    },
    {
      id: 'rem-paid-transit',
      issue: 'Paid shipments still marked In transit',
      affectedCount: `${paidInTransit.length} jobs`,
      exampleJobs: paidInTransit.slice(0, 3).map((s) => s.jobNo),
      recommendedAction:
        'Confirm whether advance payment terms apply or update completed shipments to Delivered.',
      owner: 'Branch Ops',
      priority: 'Medium',
      status: 'Open',
    },
  ];
}
