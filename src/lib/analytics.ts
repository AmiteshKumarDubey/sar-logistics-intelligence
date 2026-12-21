import {
  computeWeightedGpPct,
  multiplyAmountByRate,
  productScaledToNumber2,
} from '@/lib/money';
import type {
  Currency,
  DashboardFilters,
  DimensionMetrics,
  ExceptionCategory,
  ExceptionRow,
  FxRates,
  KpiSummary,
  MonthlyMetric,
  Shipment,
} from '@/types/shipment';

export const DEFAULT_FX_RATES: FxRates = {
  INR: 1,
  USD: 84,
  AED: 22.9,
};

export const DEFAULT_AS_OF_DATE = '2026-12-21';
export const ALT_AS_OF_DATE = '2026-12-15';

export const DEFAULT_FILTERS: DashboardFilters = {
  month: 'ALL',
  zone: 'ALL',
  branch: 'ALL',
  salesperson: 'ALL',
  mode: 'ALL',
  direction: 'ALL',
  status: 'ACTIVE',
  asOfDate: DEFAULT_AS_OF_DATE,
  excludeOutliers10x: false,
};

const OUTLIER_FLAGS = new Set([
  'suspected_10x_revenue_typo',
  'suspected_10x_cost_typo',
]);

export function isOutlier10x(s: Shipment): boolean {
  return s.flags.some((f) => OUTLIER_FLAGS.has(f));
}

/** Strict UTC calendar-day difference (dateB - dateA) to prevent DST/TZ shifts. */
export function diffCalendarDays(dateA: string, dateB: string): number {
  const [ay, am, ad] = dateA.split('-').map(Number);
  const [by, bm, bd] = dateB.split('-').map(Number);
  const utcA = Date.UTC(ay, am - 1, ad);
  const utcB = Date.UTC(by, bm - 1, bd);
  return Math.round((utcB - utcA) / 86_400_000);
}

/** Check whether a shipment is genuinely unpaid (does NOT misclassify ambiguous paid rows). */
export function isGenuinelyUnpaid(s: Shipment): boolean {
  return s.status !== 'Cancelled' && s.paymentDateStatus === 'missing';
}

/** Compute days unpaid as of asOfDate; null if paid, cancelled, or invoiceDate missing/ambiguous. */
export function getDaysUnpaid(s: Shipment, asOfDate: string): number | null {
  if (!isGenuinelyUnpaid(s) || s.invoiceDate === null) {
    return null;
  }
  return diffCalendarDays(s.invoiceDate, asOfDate);
}

export function getRate(currency: Currency, fxRates: FxRates): number {
  const rate = fxRates[currency];
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Invalid FX rate for ${currency}: ${rate}`);
  }
  return rate;
}

/**
 * Filter shipments consistently across all dashboard widgets.
 * When `month === 'ALL'`, rows with ambiguous (null) bookingMonth are retained.
 * When a specific `month` is chosen, those rows are excluded and counted separately.
 */
export function filterShipments(
  shipments: Shipment[],
  filters: DashboardFilters,
  options?: { ignoreOutlierToggle?: boolean }
): Shipment[] {
  return shipments.filter((s) => {
    // Status scope
    if (filters.status === 'ACTIVE') {
      if (s.status === 'Cancelled') return false;
    } else if (filters.status !== 'ALL') {
      if (s.status !== filters.status) return false;
    }

    // Specific month filter excludes ambiguous (null) bookingMonth
    if (filters.month !== 'ALL' && s.bookingMonth !== filters.month) {
      return false;
    }

    if (filters.zone !== 'ALL' && s.zone !== filters.zone) return false;
    if (filters.branch !== 'ALL' && s.branch !== filters.branch) return false;
    if (filters.salesperson !== 'ALL' && s.salesperson !== filters.salesperson) return false;
    if (filters.mode !== 'ALL' && s.mode !== filters.mode) return false;
    if (filters.direction !== 'ALL' && s.direction !== filters.direction) return false;

    if (!options?.ignoreOutlierToggle && filters.excludeOutliers10x && isOutlier10x(s)) {
      return false;
    }

    return true;
  });
}

/** Count how many matching shipments are excluded solely because their bookingMonth is ambiguous. */
export function countExcludedByMonthFilter(
  shipments: Shipment[],
  filters: DashboardFilters
): number {
  if (filters.month === 'ALL') return 0;
  const withoutMonth = filterShipments(shipments, { ...filters, month: 'ALL' });
  return withoutMonth.filter((s) => s.bookingMonth === null).length;
}

/** Compute exact consolidated KPI metrics using BigInt scaled arithmetic. */
export function computeKpis(
  shipments: Shipment[],
  fxRates: FxRates,
  asOfDate: string
): KpiSummary {
  let revScaled = 0n;
  let costScaled = 0n;

  let outlier10xCount = 0;
  let outlierRevScaled = 0n;
  let outlierCostScaled = 0n;

  const paymentDaysValues: number[] = [];
  let paidJobsExcludedAmbiguous = 0;
  let paidJobsExcludedInvalid = 0;

  let unpaidJobsEligible = 0;
  let unpaidOver60DaysCount = 0;
  let unpaidExcludedNoInvoice = 0;
  let unpaidExcludedAmbiguousInv = 0;

  let deliveredNoInvoiceCount = 0;
  let negativeMarginCount = 0;

  const byCurrencyRaw: Record<
    Currency,
    { jobs: number; revCents: bigint; costCents: bigint }
  > = {
    INR: { jobs: 0, revCents: 0n, costCents: 0n },
    USD: { jobs: 0, revCents: 0n, costCents: 0n },
    AED: { jobs: 0, revCents: 0n, costCents: 0n },
  };

  for (const s of shipments) {
    const rate = getRate(s.currency, fxRates);
    const rInr = multiplyAmountByRate(s.revenue, rate);
    const cInr = multiplyAmountByRate(s.cost, rate);
    revScaled += rInr;
    costScaled += cInr;

    const bucket = byCurrencyRaw[s.currency];
    bucket.jobs += 1;
    bucket.revCents += multiplyAmountByRate(s.revenue, 1) / 10_000n;
    bucket.costCents += multiplyAmountByRate(s.cost, 1) / 10_000n;

    if (isOutlier10x(s)) {
      outlier10xCount += 1;
      outlierRevScaled += rInr;
      outlierCostScaled += cInr;
    }

    if (s.flags.includes('negative_margin')) negativeMarginCount += 1;
    if (s.flags.includes('delivered_no_invoice')) deliveredNoInvoiceCount += 1;

    // Paid vs unpaid lifecycle logic (Cancelled excluded from AR aging & payment days)
    if (s.status !== 'Cancelled') {
      if (s.paymentDateStatus !== 'missing') {
        if (s.invoiceDate === null || s.paymentDate === null) {
          paidJobsExcludedAmbiguous += 1;
        } else {
          const days = diffCalendarDays(s.invoiceDate, s.paymentDate);
          if (days < 0) {
            paidJobsExcludedInvalid += 1;
          } else {
            paymentDaysValues.push(days);
          }
        }
      } else {
        // Genuinely unpaid (paymentDateStatus === 'missing')
        if (s.invoiceDateStatus === 'missing') {
          unpaidExcludedNoInvoice += 1;
        } else if (s.invoiceDate === null) {
          unpaidExcludedAmbiguousInv += 1;
        } else {
          unpaidJobsEligible += 1;
          if (diffCalendarDays(s.invoiceDate, asOfDate) > 60) {
            unpaidOver60DaysCount += 1;
          }
        }
      }
    }
  }

  const gpScaled = revScaled - costScaled;
  const outlierGpScaled = outlierRevScaled - outlierCostScaled;

  const avgPaymentDays =
    paymentDaysValues.length > 0
      ? Math.round(
          (paymentDaysValues.reduce((sum, d) => sum + d, 0) /
            paymentDaysValues.length) *
            100
        ) / 100
      : null;

  let medianPaymentDays: number | null = null;
  if (paymentDaysValues.length > 0) {
    const sorted = [...paymentDaysValues].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    medianPaymentDays =
      sorted.length % 2 === 1
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  const toCurSummary = (c: Currency) => {
    const b = byCurrencyRaw[c];
    const gpCents = b.revCents - b.costCents;
    return {
      jobs: b.jobs,
      revenue: Number(b.revCents) / 100,
      cost: Number(b.costCents) / 100,
      grossProfit: Number(gpCents) / 100,
    };
  };

  return {
    jobs: shipments.length,
    revenueInr: productScaledToNumber2(revScaled),
    costInr: productScaledToNumber2(costScaled),
    grossProfitInr: productScaledToNumber2(gpScaled),
    gpPct: computeWeightedGpPct(gpScaled, revScaled),
    avgPaymentDays,
    medianPaymentDays,
    paidJobsEligible: paymentDaysValues.length,
    paidJobsExcludedAmbiguous,
    paidJobsExcludedInvalid,
    unpaidJobsEligible,
    unpaidOver60DaysCount,
    unpaidExcludedNoInvoice,
    unpaidExcludedAmbiguousInv,
    deliveredNoInvoiceCount,
    negativeMarginCount,
    outlier10xCount,
    outlier10xRevenueInr: productScaledToNumber2(outlierRevScaled),
    outlier10xGrossProfitInr: productScaledToNumber2(outlierGpScaled),
    byCurrency: {
      INR: toCurSummary('INR'),
      USD: toCurSummary('USD'),
      AED: toCurSummary('AED'),
    },
  };
}

function groupMetrics(
  shipments: Shipment[],
  fxRates: FxRates,
  asOfDate: string,
  keyFn: (s: Shipment) => string,
  metaFn?: (s: Shipment) => Pick<DimensionMetrics, 'subtitle' | 'zone' | 'branch'>
): DimensionMetrics[] {
  interface Acc {
    jobs: number;
    revScaled: bigint;
    costScaled: bigint;
    unpaidOver60Days: number;
    negativeMarginJobs: number;
    meta: Pick<DimensionMetrics, 'subtitle' | 'zone' | 'branch'>;
  }
  const map = new Map<string, Acc>();
  let totalRevScaled = 0n;

  for (const s of shipments) {
    const key = keyFn(s);
    const rate = getRate(s.currency, fxRates);
    const r = multiplyAmountByRate(s.revenue, rate);
    const c = multiplyAmountByRate(s.cost, rate);
    totalRevScaled += r;

    let acc = map.get(key);
    if (!acc) {
      acc = {
        jobs: 0,
        revScaled: 0n,
        costScaled: 0n,
        unpaidOver60Days: 0,
        negativeMarginJobs: 0,
        meta: metaFn ? metaFn(s) : {},
      };
      map.set(key, acc);
    }
    acc.jobs += 1;
    acc.revScaled += r;
    acc.costScaled += c;
    const daysUnpaid = getDaysUnpaid(s, asOfDate);
    if (daysUnpaid !== null && daysUnpaid > 60) acc.unpaidOver60Days += 1;
    if (s.flags.includes('negative_margin')) acc.negativeMarginJobs += 1;
  }

  const out: DimensionMetrics[] = [];
  for (const [name, acc] of map.entries()) {
    const gpScaled = acc.revScaled - acc.costScaled;
    out.push({
      name,
      ...acc.meta,
      jobs: acc.jobs,
      revenueInr: productScaledToNumber2(acc.revScaled),
      costInr: productScaledToNumber2(acc.costScaled),
      grossProfitInr: productScaledToNumber2(gpScaled),
      gpPct: computeWeightedGpPct(gpScaled, acc.revScaled),
      shareOfRevenuePct: computeWeightedGpPct(acc.revScaled, totalRevScaled),
      unpaidOver60Days: acc.unpaidOver60Days,
      negativeMarginJobs: acc.negativeMarginJobs,
    });
  }
  return out;
}

export function computeZoneMetrics(
  shipments: Shipment[],
  fxRates: FxRates,
  asOfDate: string
): DimensionMetrics[] {
  return groupMetrics(shipments, fxRates, asOfDate, (s) => s.zone).sort(
    (a, b) => b.revenueInr - a.revenueInr
  );
}

export function computeBranchMetrics(
  shipments: Shipment[],
  fxRates: FxRates,
  asOfDate: string
): DimensionMetrics[] {
  return groupMetrics(
    shipments,
    fxRates,
    asOfDate,
    (s) => s.branch,
    (s) => ({ zone: s.zone, subtitle: s.zone })
  ).sort((a, b) => b.revenueInr - a.revenueInr);
}

export function computeSalespersonMetrics(
  shipments: Shipment[],
  fxRates: FxRates,
  asOfDate: string,
  sortBy: 'revenue' | 'gp' = 'revenue'
): DimensionMetrics[] {
  const rows = groupMetrics(
    shipments,
    fxRates,
    asOfDate,
    (s) => s.salesperson,
    (s) => ({ branch: s.branch, zone: s.zone, subtitle: `${s.branch} · ${s.zone}` })
  );
  return rows.sort((a, b) =>
    sortBy === 'revenue'
      ? b.revenueInr - a.revenueInr || b.grossProfitInr - a.grossProfitInr
      : b.grossProfitInr - a.grossProfitInr || b.revenueInr - a.revenueInr
  );
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonthLabel(monthIso: string): string {
  const [y, m] = monthIso.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthIso;
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function computeMonthlyTrend(
  shipments: Shipment[],
  fxRates: FxRates
): MonthlyMetric[] {
  const map = new Map<string, { jobs: number; revScaled: bigint; costScaled: bigint }>();
  for (const s of shipments) {
    if (!s.bookingMonth) continue;
    const rate = getRate(s.currency, fxRates);
    const r = multiplyAmountByRate(s.revenue, rate);
    const c = multiplyAmountByRate(s.cost, rate);
    const acc = map.get(s.bookingMonth) ?? { jobs: 0, revScaled: 0n, costScaled: 0n };
    acc.jobs += 1;
    acc.revScaled += r;
    acc.costScaled += c;
    map.set(s.bookingMonth, acc);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, acc]) => {
      const gp = acc.revScaled - acc.costScaled;
      return {
        month,
        label: formatMonthLabel(month),
        jobs: acc.jobs,
        revenueInr: productScaledToNumber2(acc.revScaled),
        grossProfitInr: productScaledToNumber2(gp),
        gpPct: computeWeightedGpPct(gp, acc.revScaled),
      };
    });
}

/** Build actionable operational exceptions list responding dynamically to filters & asOfDate. */
export function buildExceptionRows(
  shipments: Shipment[],
  fxRates: FxRates,
  asOfDate: string,
  category: ExceptionCategory = 'ALL'
): ExceptionRow[] {
  const rows: ExceptionRow[] = [];

  for (const s of shipments) {
    const daysUnpaid = getDaysUnpaid(s, asOfDate);
    const categories: Exclude<ExceptionCategory, 'ALL'>[] = [];

    if (s.flags.includes('negative_margin')) categories.push('negative_margin');
    if (daysUnpaid !== null && daysUnpaid > 60) categories.push('unpaid_over_60d');
    if (s.flags.includes('delivered_no_invoice')) categories.push('delivered_no_invoice');
    if (isOutlier10x(s)) categories.push('suspected_10x_outlier');
    if (s.flags.includes('invoice_before_booking')) categories.push('invoice_before_booking');
    if (s.flags.includes('in_transit_no_invoice')) categories.push('in_transit_no_invoice');
    if (s.flags.includes('paid_while_in_transit')) categories.push('paid_while_in_transit');

    if (categories.length === 0) continue;
    if (category !== 'ALL' && !categories.includes(category)) continue;

    const rate = getRate(s.currency, fxRates);
    const rScaled = multiplyAmountByRate(s.revenue, rate);
    const cScaled = multiplyAmountByRate(s.cost, rate);
    const gpScaled = rScaled - cScaled;

    let primarySeverity: 'critical' | 'warning' | 'info' = 'info';
    if (
      categories.includes('suspected_10x_outlier') ||
      categories.includes('negative_margin') ||
      categories.includes('delivered_no_invoice')
    ) {
      primarySeverity = 'critical';
    } else if (
      categories.includes('unpaid_over_60d') ||
      categories.includes('invoice_before_booking')
    ) {
      primarySeverity = 'warning';
    }

    rows.push({
      shipment: s,
      revenueInr: productScaledToNumber2(rScaled),
      costInr: productScaledToNumber2(cScaled),
      grossProfitInr: productScaledToNumber2(gpScaled),
      gpPct: computeWeightedGpPct(gpScaled, rScaled),
      daysUnpaid,
      categories,
      primarySeverity,
    });
  }

  return rows;
}

/** Extract sorted filter dropdown options from full cleaned dataset. */
export function getFilterOptions(shipments: Shipment[]) {
  const months = [...new Set(shipments.map((s) => s.bookingMonth).filter((m): m is string => m !== null))].sort();
  const zones = [...new Set(shipments.map((s) => s.zone))].sort();
  const branches = [...new Set(shipments.map((s) => s.branch))].sort();
  const salespersons = [...new Set(shipments.map((s) => s.salesperson))].sort();
  const modes = [...new Set(shipments.map((s) => s.mode))].sort();
  const directions = [...new Set(shipments.map((s) => s.direction))].sort();
  return { months, zones, branches, salespersons, modes, directions };
}

/** Dynamic sensitivity comparison under the SAME active filters & FX rates. */
export function computeSensitivityComparison(
  shipments: Shipment[],
  filters: DashboardFilters,
  fxRates: FxRates
): { withOutliers: KpiSummary; withoutOutliers: KpiSummary } {
  const withRows = filterShipments(shipments, { ...filters, excludeOutliers10x: false });
  const withoutRows = filterShipments(shipments, { ...filters, excludeOutliers10x: true });
  return {
    withOutliers: computeKpis(withRows, fxRates, filters.asOfDate),
    withoutOutliers: computeKpis(withoutRows, fxRates, filters.asOfDate),
  };
}
