import { lazy, Suspense, useMemo, useState } from 'react';
import rawShipments from '@/data/shipments.json';
import rawAuditSummary from '@/data/audit_summary.json';
import { AppShell } from '@/components/layout/AppShell';
import { OverviewPage } from '@/pages/OverviewPage';
import {
  computeSensitivityComparison,
  DEFAULT_FILTERS,
  DEFAULT_FX_RATES,
} from '@/lib/analytics';
import type {
  AppPage,
  AuditSummary,
  DashboardFilters,
  FxRates,
  Shipment,
} from '@/types/shipment';

const DataQualityPage = lazy(() =>
  import('@/pages/DataQualityPage').then((m) => ({ default: m.DataQualityPage }))
);
const EnquiryTrackerPage = lazy(() =>
  import('@/pages/EnquiryTrackerPage').then((m) => ({
    default: m.EnquiryTrackerPage,
  }))
);
const AssumptionsDrawer = lazy(() =>
  import('@/components/dashboard/AssumptionsDrawer').then((m) => ({
    default: m.AssumptionsDrawer,
  }))
);

const SHIPMENTS = rawShipments as Shipment[];
const AUDIT_SUMMARY = rawAuditSummary as AuditSummary;

function PageFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[240px] items-center justify-center rounded-xl border border-slate-200 bg-white text-xs text-slate-500"
    >
      Loading view…
    </div>
  );
}

export function App() {
  const [activePage, setActivePage] = useState<AppPage>('overview');
  const [filters, setFilters] = useState<DashboardFilters>({ ...DEFAULT_FILTERS });
  const [fxRates, setFxRates] = useState<FxRates>({ ...DEFAULT_FX_RATES });
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);

  const handleFilterChange = <K extends keyof DashboardFilters>(
    key: K,
    value: DashboardFilters[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetFilters = () => {
    setFilters((prev) => ({
      ...DEFAULT_FILTERS,
      asOfDate: prev.asOfDate,
      excludeOutliers10x: prev.excludeOutliers10x,
    }));
  };

  const sensitivity = useMemo(
    () => computeSensitivityComparison(SHIPMENTS, filters, fxRates),
    [filters, fxRates]
  );

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setActivePage}
      fxRates={fxRates}
      asOfDate={filters.asOfDate}
      onOpenAssumptions={() => setAssumptionsOpen(true)}
    >
      {activePage === 'overview' ? (
        <OverviewPage
          shipments={SHIPMENTS}
          filters={filters}
          onFilterChange={handleFilterChange}
          onResetFilters={handleResetFilters}
          fxRates={fxRates}
          onOpenAssumptions={() => setAssumptionsOpen(true)}
          withOutliersKpis={sensitivity.withOutliers}
          withoutOutliersKpis={sensitivity.withoutOutliers}
        />
      ) : (
        <Suspense fallback={<PageFallback />}>
          {activePage === 'data-quality' ? (
            <DataQualityPage
              shipments={SHIPMENTS}
              auditSummary={AUDIT_SUMMARY}
              fxRates={fxRates}
              asOfDate={filters.asOfDate}
              onOpenAssumptions={() => setAssumptionsOpen(true)}
            />
          ) : (
            <EnquiryTrackerPage />
          )}
        </Suspense>
      )}

      {assumptionsOpen && (
        <Suspense fallback={null}>
          <AssumptionsDrawer
            open={assumptionsOpen}
            onClose={() => setAssumptionsOpen(false)}
            fxRates={fxRates}
            onApplyFxRates={setFxRates}
            asOfDate={filters.asOfDate}
            onChangeAsOfDate={(d) => handleFilterChange('asOfDate', d)}
            excludeOutliers10x={filters.excludeOutliers10x}
            onToggleOutliers={(ex) => handleFilterChange('excludeOutliers10x', ex)}
            withOutliers={sensitivity.withOutliers}
            withoutOutliers={sensitivity.withoutOutliers}
          />
        </Suspense>
      )}
    </AppShell>
  );
}

export default App;
