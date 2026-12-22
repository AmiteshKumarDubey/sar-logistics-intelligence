import { describe, expect, it } from 'vitest';
import rawShipments from '@/data/shipments.json';
import rawAuditSummary from '@/data/audit_summary.json';
import { DEFAULT_AS_OF_DATE, DEFAULT_FX_RATES, ALT_AS_OF_DATE } from '@/lib/analytics';
import {
  buildBranchRemediationItems,
  buildDataIssueCatalog,
  computeDynamicReconciliation,
  getFinancialOutliers,
} from '@/lib/dataQuality';
import type { AuditSummary, Shipment } from '@/types/shipment';

const SHIPMENTS = rawShipments as Shipment[];
const AUDIT_SUMMARY = rawAuditSummary as AuditSummary;

describe('Dynamic Data Quality reconciliation', () => {
  it('matches all Python ETL reconciliation benchmarks exactly at default indicative FX', () => {
    const rec = computeDynamicReconciliation(SHIPMENTS, AUDIT_SUMMARY, DEFAULT_FX_RATES);

    // Raw
    expect(rec.raw.jobs).toBe(1530);
    expect(rec.raw.revenueInr).toBe(AUDIT_SUMMARY.reconciliation.raw.revenueInr);
    expect(rec.raw.grossProfitInr).toBe(AUDIT_SUMMARY.reconciliation.raw.grossProfitInr);
    expect(rec.raw.gpPct).toBe(AUDIT_SUMMARY.reconciliation.raw.gpPct);

    // Deduplicated
    expect(rec.deduplicated.jobs).toBe(1500);
    expect(rec.deduplicated.revenueInr).toBe(AUDIT_SUMMARY.reconciliation.deduplicated.revenueInr);
    expect(rec.deduplicated.grossProfitInr).toBe(
      AUDIT_SUMMARY.reconciliation.deduplicated.grossProfitInr
    );

    // Active
    expect(rec.active.jobs).toBe(1385);
    expect(rec.active.revenueInr).toBe(AUDIT_SUMMARY.reconciliation.active.revenueInr);
    expect(rec.active.grossProfitInr).toBe(AUDIT_SUMMARY.reconciliation.active.grossProfitInr);
    expect(rec.active.gpPct).toBe(AUDIT_SUMMARY.reconciliation.active.gpPct);

    // Sensitivity (excl. 9 unverified 10x outliers)
    expect(rec.sensitivityWithoutOutliers.jobs).toBe(1376);
    expect(rec.sensitivityWithoutOutliers.revenueInr).toBe(
      AUDIT_SUMMARY.reconciliation.sensitivityActiveExcl10xOutliers.revenueInr
    );
    expect(rec.sensitivityWithoutOutliers.grossProfitInr).toBe(
      AUDIT_SUMMARY.reconciliation.sensitivityActiveExcl10xOutliers.grossProfitInr
    );

    // Currency-separated native totals stay exact
    expect(rec.active.byCurrency?.INR?.jobs).toBe(1265);
    expect(rec.active.byCurrency?.USD?.jobs).toBe(68);
    expect(rec.active.byCurrency?.AED?.jobs).toBe(52);
    expect(rec.raw.byCurrency?.AED?.jobs).toBe(53);
  });

  it('recomputes raw, deduplicated, and active stages cleanly under custom FX rates', () => {
    const customFx = { INR: 1, USD: 90, AED: 25 };
    const rec = computeDynamicReconciliation(SHIPMENTS, AUDIT_SUMMARY, customFx);
    const defaultRec = computeDynamicReconciliation(
      SHIPMENTS,
      AUDIT_SUMMARY,
      DEFAULT_FX_RATES
    );

    expect(rec.raw.revenueInr).toBeGreaterThan(defaultRec.raw.revenueInr);
    expect(rec.active.revenueInr).toBeGreaterThan(defaultRec.active.revenueInr);
    // Native currency amounts must remain completely unchanged
    expect(rec.active.byCurrency?.USD?.revenue).toBe(defaultRec.active.byCurrency?.USD?.revenue);
    expect(rec.active.byCurrency?.AED?.revenue).toBe(defaultRec.active.byCurrency?.AED?.revenue);
    expect(rec.active.byCurrency?.INR?.revenue).toBe(defaultRec.active.byCurrency?.INR?.revenue);
  });
});

describe('Financial anomaly analysis & issue catalog', () => {
  it('returns all 9 suspected 10x outliers (4 revenue + 5 cost) unmodified', () => {
    const outliers = getFinancialOutliers(SHIPMENTS, DEFAULT_FX_RATES);
    expect(outliers).toHaveLength(9);
    expect(
      outliers.filter((o) => o.outlierType === 'suspected_10x_revenue_typo')
    ).toHaveLength(4);
    expect(
      outliers.filter((o) => o.outlierType === 'suspected_10x_cost_typo')
    ).toHaveLength(5);

    const sar27487 = outliers.find((o) => o.shipment.jobNo === 'SAR27487');
    expect(sar27487?.shipment.revenue).toBe(5445100);
    expect(sar27487?.shipment.cost).toBe(492510);
  });

  it('catalogs all audited issues and updates unpaid >60d dynamically with asOfDate', () => {
    const catDefault = buildDataIssueCatalog(SHIPMENTS, AUDIT_SUMMARY, DEFAULT_AS_OF_DATE);
    const catAlt = buildDataIssueCatalog(SHIPMENTS, AUDIT_SUMMARY, ALT_AS_OF_DATE);

    expect(catDefault.length).toBeGreaterThanOrEqual(12);
    expect(catDefault.find((i) => i.id === 'exact-duplicates')?.countValue).toBe(30);
    expect(catDefault.find((i) => i.id === 'salesperson-aliases')?.countValue).toBe(34);
    expect(catDefault.find((i) => i.id === 'branch-zone-mismatch')?.countValue).toBe(6);
    expect(catDefault.find((i) => i.id === 'ambiguous-dates')?.countValue).toBe(33);
    expect(catDefault.find((i) => i.id === 'suspected-10x-outliers')?.countValue).toBe(9);
    expect(catDefault.find((i) => i.id === 'suspected-10x-outliers')?.classification).toBe(
      'Suspected Anomaly — Needs Verification'
    );
    expect(catDefault.find((i) => i.id === 'cancelled-shipments')?.classification).toBe(
      'Business Scope Exclusion'
    );
    expect(catDefault.find((i) => i.id === 'cancelled-nonzero')?.countValue).toBe(10);
    expect(catDefault.find((i) => i.id === 'cancelled-nonzero')?.classification).toBe(
      'Suspected Anomaly — Needs Verification'
    );
    expect(catDefault.find((i) => i.id === 'unpaid-over-60d')?.countValue).toBe(227);
    expect(catAlt.find((i) => i.id === 'unpaid-over-60d')?.countValue).toBe(175);
  });

  it('keeps all branch remediation action items honestly marked Open', () => {
    const items = buildBranchRemediationItems(SHIPMENTS, AUDIT_SUMMARY);
    expect(items.length).toBeGreaterThanOrEqual(6);
    expect(items.every((i) => i.status === 'Open')).toBe(true);
    expect(items.every((i) => i.exampleJobs.length > 0)).toBe(true);
  });
});
