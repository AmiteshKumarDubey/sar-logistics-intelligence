import { RotateCcw, Filter, AlertCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/controls';
import { Button } from '@/components/ui/button';
import { formatMonthLabel } from '@/lib/analytics';
import type { DashboardFilters, StatusFilterValue } from '@/types/shipment';

interface FilterBarProps {
  filters: DashboardFilters;
  options: {
    months: string[];
    zones: string[];
    branches: string[];
    salespersons: string[];
    modes: string[];
    directions: string[];
  };
  onChange: <K extends keyof DashboardFilters>(key: K, value: DashboardFilters[K]) => void;
  onReset: () => void;
  excludedByMonthCount: number;
  hasActiveCustomFilters: boolean;
}

export function FilterBar({
  filters,
  options,
  onChange,
  onReset,
  excludedByMonthCount,
  hasActiveCustomFilters,
}: FilterBarProps) {
  const activeFilterCount = [
    filters.month !== 'ALL',
    filters.zone !== 'ALL',
    filters.branch !== 'ALL',
    filters.salesperson !== 'ALL',
    filters.mode !== 'ALL',
    filters.direction !== 'ALL',
    filters.status !== 'ACTIVE',
  ].filter(Boolean).length;

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-xs font-semibold text-slate-700">Dashboard Filters</span>
          {activeFilterCount > 0 ? (
            <span className="rounded-full bg-[#0f2942]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0f2942]">
              {activeFilterCount} active
            </span>
          ) : (
            <span className="hidden text-[11px] text-slate-400 sm:inline">
              All KPIs, charts, rankings &amp; exceptions update together
            </span>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onReset}
          disabled={!hasActiveCustomFilters}
        >
          <RotateCcw className="h-3 w-3" />
          Reset Filters
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-[repeat(6,minmax(0,1fr))_minmax(185px,1.25fr)]">
        <label className="space-y-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Month
          </span>
          <Select
            aria-label="Filter by month"
            value={filters.month}
            onChange={(e) => onChange('month', e.target.value)}
          >
            <option value="ALL">All Months</option>
            {options.months.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Zone
          </span>
          <Select
            aria-label="Filter by zone"
            value={filters.zone}
            onChange={(e) => onChange('zone', e.target.value)}
          >
            <option value="ALL">All Zones</option>
            {options.zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Branch
          </span>
          <Select
            aria-label="Filter by branch"
            value={filters.branch}
            onChange={(e) => onChange('branch', e.target.value)}
          >
            <option value="ALL">All Branches</option>
            {options.branches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Salesperson
          </span>
          <Select
            aria-label="Filter by salesperson"
            value={filters.salesperson}
            onChange={(e) => onChange('salesperson', e.target.value)}
          >
            <option value="ALL">All Salespeople</option>
            {options.salespersons.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Mode
          </span>
          <Select
            aria-label="Filter by mode"
            value={filters.mode}
            onChange={(e) => onChange('mode', e.target.value)}
          >
            <option value="ALL">All Modes</option>
            {options.modes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Direction
          </span>
          <Select
            aria-label="Filter by direction"
            value={filters.direction}
            onChange={(e) => onChange('direction', e.target.value)}
          >
            <option value="ALL">All Directions</option>
            {options.directions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </label>

        <label className="space-y-1 sm:col-span-2 md:col-span-1">
          <span className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
            Status
          </span>
          <Select
            aria-label="Filter by status"
            value={filters.status}
            onChange={(e) => onChange('status', e.target.value as StatusFilterValue)}
          >
            <option value="ACTIVE">Active (Excl. Cancelled)</option>
            <option value="ALL">All (Incl. Cancelled)</option>
            <option value="Booked">Booked</option>
            <option value="In transit">In transit</option>
            <option value="Delivered">Delivered</option>
            <option value="Cancelled">Cancelled</option>
          </Select>
        </label>
      </div>

      {filters.month !== 'ALL' && excludedByMonthCount > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-900">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>
            <strong>Date coverage notice:</strong> {excludedByMonthCount} shipment
            {excludedByMonthCount === 1 ? '' : 's'} with unresolved ambiguous booking dates
            {excludedByMonthCount === 1 ? ' is' : ' are'} excluded while filtering by{' '}
            <strong>{formatMonthLabel(filters.month)}</strong>. Select{' '}
            <strong>All Months</strong> to include them.
          </span>
        </div>
      )}
    </Card>
  );
}
