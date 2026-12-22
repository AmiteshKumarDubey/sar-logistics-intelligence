import { describe, expect, it } from 'vitest';
import rawShipments from '@/data/shipments.json';
import {
  computeBranchMetrics,
  computeKpis,
  computeSalespersonMetrics,
  computeZoneMetrics,
  DEFAULT_AS_OF_DATE,
  DEFAULT_FILTERS,
  DEFAULT_FX_RATES,
  filterShipments,
} from '@/lib/analytics';
import { deriveOverviewInsights, pluralize } from '@/lib/insights';
import type { Shipment } from '@/types/shipment';

const SHIPMENTS = rawShipments as Shipment[];

describe('pluralize helper', () => {
  it('handles singular, plural, zero, and custom plural forms', () => {
    expect(pluralize(1, 'zone')).toBe('1 zone');
    expect(pluralize(4, 'zone')).toBe('4 zones');
    expect(pluralize(0, 'outlier')).toBe('0 outliers');
    expect(pluralize(1, 'salesperson', 'salespeople')).toBe('1 salesperson');
    expect(pluralize(24, 'salesperson', 'salespeople')).toBe('24 salespeople');
  });
});

describe('deriveOverviewInsights', () => {
  it('returns empty array when no jobs match filters', () => {
    const kpis = computeKpis([], DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    expect(deriveOverviewInsights(kpis, [], [], [], DEFAULT_AS_OF_DATE)).toEqual([]);
  });

  it('derives strictly data-driven insights for default active dataset', () => {
    const active = filterShipments(SHIPMENTS, DEFAULT_FILTERS);
    const kpis = computeKpis(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const zones = computeZoneMetrics(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const branches = computeBranchMetrics(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const reps = computeSalespersonMetrics(active, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);

    const insights = deriveOverviewInsights(kpis, zones, branches, reps, DEFAULT_AS_OF_DATE);
    expect(insights.length).toBeGreaterThanOrEqual(3);
    expect(insights.find((i) => i.id === 'top-zone')?.label).toBe('Leading Zone');
    expect(insights.find((i) => i.id === 'ar-overdue')?.message).toContain('227 of 800');
    expect(insights.find((i) => i.id === 'neg-margin')?.message).toContain('20 jobs');
  });

  it('switches copy cleanly when filtered to a single zone and single branch', () => {
    const single = filterShipments(SHIPMENTS, {
      ...DEFAULT_FILTERS,
      zone: 'West',
      branch: 'Pune',
    });
    const kpis = computeKpis(single, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const zones = computeZoneMetrics(single, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const branches = computeBranchMetrics(single, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);
    const reps = computeSalespersonMetrics(single, DEFAULT_FX_RATES, DEFAULT_AS_OF_DATE);

    const insights = deriveOverviewInsights(kpis, zones, branches, reps, DEFAULT_AS_OF_DATE);
    expect(insights.find((i) => i.id === 'top-zone')?.label).toBe('Selected Zone');
    expect(insights.find((i) => i.id === 'top-rep')?.label).toBe('Top Salesperson');
  });
});
