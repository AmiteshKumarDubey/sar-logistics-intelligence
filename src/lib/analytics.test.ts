import { describe, expect, it } from 'vitest';
import rawShipments from '@/data/shipments.json';
import auditSummary from '@/data/audit_summary.json';
import {
  ALT_AS_OF_DATE,
  buildExceptionRows,
  computeBranchMetrics,
  computeKpis,
  computeMonthlyTrend,
  computeSalespersonMetrics,
  computeSensitivityComparison,
  computeZoneMetrics,
  countExcludedByMonthFilter,
  DEFAULT_AS_OF_DATE,
  DEFAULT_FILTERS,
  DEFAULT_FX_RATES,
  filterShipments,
  getDaysUnpaid,
  isGenuinelyUnpaid,
} from '@/lib/analytics';
import {
  computeWeightedGpPct,
  multiplyAmountByRate,
  productScaledToNumber2,
} from '@/lib/money';
import type { Shipment } from '@/types/shipment';

const SHIPMENTS = rawShipments as Shipment[];

function makeShipment(overrides: Partial<Shipment>): Shipment {
  return {
    jobNo: 'SAR99001',
    bookingDate: '2026-10-05',
    bookingMonth: '2026-10',
    bookingDateRaw: '05/10/2026',
    bookingDateStatus: 'exact_dmy',
    bookingDateCandidates: null,
    invoiceDate: '2026-10-12',
    invoiceDateRaw: '12/10/2026',
    invoiceDateStatus: 'exact_dmy',
    invoiceDateCandidates: null,
    paymentDate: null,
    paymentDateRaw: null,
    paymentDateStatus: 'missing',
    paymentDateCandidates: null,
    paymentDays: null,
    branch: 'Mumbai',
    zone: 'West',
    zoneRaw: 'West',
    salesperson: 'Priya Nair',
    salespersonRaw: 'Priya Nair',
    customerCode: 'CUST-001',
    mode: 'Sea',
    direction: 'Export',
    origin: 'INNSA',
    destination: 'NLRTM',
    currency: 'INR',
    revenue: 1000,
    cost: 800,
    grossProfit: 200,
    gpPct: 20,
    revenueInr: 1000,
    costInr: 800,
    grossProfitInr: 200,
    status: 'Delivered',
    flags: [],
    hasDataError: false,
    hasBusinessException: false,
    ...overrides,
  };
}

describe('Exact scaled BigInt arithmetic', () => {
  it('avoids cumulative rounding drift across AED conversions', () => {
    const a = multiplyAmountByRate(100.01, 22.9);
    const b = multiplyAmountByRate(200.02, 22.9);
    const total = a + b;
    expect(productScaledToNumber2(total)).toBe(6870.69);
  });

  it('returns null GP% when revenue is zero', () => {
    expect(computeWeightedGpPct(0n, 0n)).toBeNull();
    expect(computeWeightedGpPct(-100n, 0n)).toBeNull();
  });

  it('computes weighted GP% (not unweighted average of percentages)', () => {
    // 1000 rev @ 50% margin (+500 GP) + 9000 rev @ 10% margin (+900 GP) = 1400/10000 = 14.00%
    const rows = [
      makeShipment({ jobNo: 'SAR1', revenue: 1000, cost: 500 }),
      makeShipment({ jobNo: 'SAR2', revenue: 9000, cost: 8100 }),
    ];
    const kpis = computeKpis(rows, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    expect(kpis.revenueInr).toBe(10000);
    expect(kpis.grossProfitInr).toBe(1400);
    expect(kpis.gpPct).toBe(14);
  });
});

describe('Real dataset benchmark reconciliation', () => {
  it('matches default active benchmarks exactly (no rounding drift)', () => {
    const active = filterShipments(SHIPMENTS, DEFAULT_FILTERS);
    const kpis = computeKpis(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);

    expect(kpis.jobs).toBe(1385);
    expect(kpis.revenueInr).toBe(361720752.12);
    expect(kpis.grossProfitInr).toBe(51375555.81);
    expect(kpis.gpPct).toBe(14.2);
    expect(kpis.avgPaymentDays).toBe(42.15);
    expect(kpis.paidJobsEligible).toBe(431);
    expect(kpis.paidJobsExcludedAmbiguous).toBe(18);
    expect(kpis.unpaidOver60DaysCount).toBe(227);
    expect(kpis.deliveredNoInvoiceCount).toBe(18);
    expect(kpis.outlier10xCount).toBe(9);

    // Cross-check directly against Python ETL audit_summary.json
    expect(kpis.revenueInr).toBe(auditSummary.reconciliation.active.revenueInr);
    expect(kpis.grossProfitInr).toBe(auditSummary.reconciliation.active.grossProfitInr);
  });

  it('matches alternative snapshot (2026-12-15) unpaid >60d count', () => {
    const active = filterShipments(SHIPMENTS, {
      ...DEFAULT_FILTERS,
      asOfDate: ALT_AS_OF_DATE,
    });
    const kpis = computeKpis(active, DEFAULT_FX_RATES, ALT_AS_OF_DATE);
    expect(kpis.unpaidOver60DaysCount).toBe(175);
  });

  it('matches ALL (including Cancelled) deduplicated reconciliation', () => {
    const allDedup = filterShipments(SHIPMENTS, {
      ...DEFAULT_FILTERS,
      status: 'ALL',
    });
    const kpis = computeKpis(allDedup, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    expect(kpis.jobs).toBe(1500);
    expect(kpis.revenueInr).toBe(364074952.12);
    expect(kpis.grossProfitInr).toBe(51624755.81);
  });

  it('computes 10x outlier sensitivity cleanly without mutating source rows', () => {
    const cmp = computeSensitivityComparison(
      SHIPMENTS,
      DEFAULT_FILTERS,
      DEFAULT_FX_RATES
    );
    expect(cmp.withOutliers.jobs).toBe(1385);
    expect(cmp.withoutOutliers.jobs).toBe(1376);
    expect(cmp.withoutOutliers.revenueInr).toBe(351379752.12);
    expect(cmp.withoutOutliers.grossProfitInr).toBe(53655045.81);
    expect(cmp.withoutOutliers.gpPct).toBe(15.27);
  });

  it('zone, branch, and salesperson totals sum back to exact active revenue', () => {
    const active = filterShipments(SHIPMENTS, DEFAULT_FILTERS);
    const zones = computeZoneMetrics(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const branches = computeBranchMetrics(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const reps = computeSalespersonMetrics(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE, 'revenue');

    expect(zones).toHaveLength(4);
    expect(branches).toHaveLength(12);
    expect(reps).toHaveLength(24);
    expect(zones.reduce((s, z) => s + z.jobs, 0)).toBe(1385);
    expect(branches.reduce((s, b) => s + b.jobs, 0)).toBe(1385);
    expect(reps.reduce((s, r) => s + r.jobs, 0)).toBe(1385);
    // All Pune jobs normalized to West
    expect(branches.find((b) => b.name === 'Pune')?.zone).toBe('West');
  });
});

describe('Unknown dates, payment aging & combined filters', () => {
  it('All Months includes the 11 active ambiguous booking dates; specific month excludes them', () => {
    const allMonths = filterShipments(SHIPMENTS, DEFAULT_FILTERS);
    expect(allMonths.filter((s) => s.bookingMonth === null)).toHaveLength(11);

    const sepOnly = filterShipments(SHIPMENTS, {
      ...DEFAULT_FILTERS,
      month: '2026-09',
    });
    expect(sepOnly.every((s) => s.bookingMonth === '2026-09')).toBe(true);
    expect(countExcludedByMonthFilter(SHIPMENTS, { ...DEFAULT_FILTERS, month: '2026-09' })).toBe(11);
    expect(countExcludedByMonthFilter(SHIPMENTS, DEFAULT_FILTERS)).toBe(0);

    const trend = computeMonthlyTrend(allMonths, DEFAULT_FX_RATES);
    expect(trend.reduce((sum, m) => sum + m.jobs, 0)).toBe(1385 - 11);
  });

  it('never classifies genuinely paid shipments with ambiguous payment dates as unpaid', () => {
    const paidAmbig = makeShipment({
      jobNo: 'SAR_AMB_PAY',
      invoiceDate: '2026-09-15',
      paymentDate: null,
      paymentDateRaw: 'excel:2026-10-11',
      paymentDateStatus: 'ambiguous',
      paymentDays: null,
    });
    expect(isGenuinelyUnpaid(paidAmbig)).toBe(false);
    expect(getDaysUnpaid(paidAmbig, DEFAULT_AS_OF_DATE)).toBeNull();

    const kpis = computeKpis([paidAmbig], DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    expect(kpis.paidJobsEligible).toBe(0);
    expect(kpis.paidJobsExcludedAmbiguous).toBe(1);
    expect(kpis.unpaidJobsEligible).toBe(0);
    expect(kpis.unpaidOver60DaysCount).toBe(0);
    expect(kpis.avgPaymentDays).toBeNull();

    const exceptions = buildExceptionRows([paidAmbig], DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE, 'unpaid_over_60d');
    expect(exceptions).toHaveLength(0);
  });

  it('handles zero-revenue selection safely without NaN', () => {
    const zeroRows = [
      makeShipment({ jobNo: 'SAR_Z1', status: 'Cancelled', revenue: 0, cost: 0 }),
    ];
    const kpis = computeKpis(zeroRows, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    expect(kpis.revenueInr).toBe(0);
    expect(kpis.grossProfitInr).toBe(0);
    expect(kpis.gpPct).toBeNull();
    expect(kpis.avgPaymentDays).toBeNull();
  });

  it('recomputes revenue and GP accurately under custom FX rates', () => {
    const rows = [
      makeShipment({ jobNo: 'SAR_USD', currency: 'USD', revenue: 100, cost: 80 }),
      makeShipment({ jobNo: 'SAR_AED', currency: 'AED', revenue: 100, cost: 90 }),
      makeShipment({ jobNo: 'SAR_INR', currency: 'INR', revenue: 1000, cost: 850 }),
    ];
    const customFx = { INR: 1, USD: 90, AED: 25 };
    const kpis = computeKpis(rows, customFx, DEFAULT_AS_OF_DATE);
    // Rev = 9000 + 2500 + 1000 = 12500; Cost = 7200 + 2250 + 850 = 10300; GP = 2200
    expect(kpis.revenueInr).toBe(12500);
    expect(kpis.grossProfitInr).toBe(2200);
    expect(kpis.gpPct).toBe(17.6);
  });

  it('applies combined multi-dimensional filters consistently', () => {
    const filtered = filterShipments(SHIPMENTS, {
      ...DEFAULT_FILTERS,
      zone: 'West',
      branch: 'Pune',
      mode: 'Sea',
      direction: 'Export',
      month: '2026-10',
    });
    expect(filtered.length).toBeGreaterThan(0);
    for (const s of filtered) {
      expect(s.zone).toBe('West');
      expect(s.branch).toBe('Pune');
      expect(s.mode).toBe('Sea');
      expect(s.direction).toBe('Export');
      expect(s.bookingMonth).toBe('2026-10');
      expect(s.status).not.toBe('Cancelled');
    }
  });
});
