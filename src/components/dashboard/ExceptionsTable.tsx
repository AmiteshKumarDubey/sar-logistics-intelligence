import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/controls';
import {
  formatInrExact,
  formatIsoDate,
  formatNativeCurrency,
  formatPercent,
} from '@/lib/format';
import type { ExceptionCategory, ExceptionRow } from '@/types/shipment';

interface ExceptionsTableProps {
  rows: ExceptionRow[];
  category: ExceptionCategory;
  onChangeCategory: (cat: ExceptionCategory) => void;
  asOfDate: string;
}

type SortKey = 'severity' | 'jobNo' | 'revenueInr' | 'grossProfitInr' | 'gpPct' | 'daysUnpaid';

const CATEGORY_OPTIONS: { id: ExceptionCategory; label: string }[] = [
  { id: 'ALL', label: 'All Exceptions' },
  { id: 'negative_margin', label: 'Negative Margin' },
  { id: 'unpaid_over_60d', label: 'Unpaid >60d' },
  { id: 'delivered_no_invoice', label: 'Delivered No Invoice' },
  { id: 'suspected_10x_outlier', label: 'Suspected 10× Outlier' },
  { id: 'invoice_before_booking', label: 'Invoice < Booking' },
  { id: 'paid_while_in_transit', label: 'Paid In Transit' },
];

const CATEGORY_BADGE_MAP: Record<
  Exclude<ExceptionCategory, 'ALL'>,
  { label: string; variant: 'rose' | 'amber' | 'sky' | 'navy' | 'default' }
> = {
  negative_margin: { label: 'Neg Margin', variant: 'rose' },
  unpaid_over_60d: { label: 'Unpaid >60d', variant: 'amber' },
  delivered_no_invoice: { label: 'No Invoice', variant: 'rose' },
  suspected_10x_outlier: { label: '10× Outlier', variant: 'amber' },
  invoice_before_booking: { label: 'Inv < Book', variant: 'navy' },
  in_transit_no_invoice: { label: 'In Transit No Inv', variant: 'default' },
  paid_while_in_transit: { label: 'Paid In Transit', variant: 'sky' },
};

const SEVERITY_RANK = { critical: 3, warning: 2, info: 1 };

export function ExceptionsTable({
  rows,
  category,
  onChangeCategory,
  asOfDate,
}: ExceptionsTableProps) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('severity');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? rows.filter(({ shipment: s }) =>
          [s.jobNo, s.branch, s.zone, s.salesperson, s.customerCode, s.origin, s.destination, s.currency]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : rows;

    const mul = sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      switch (sortKey) {
        case 'severity':
          return (
            (SEVERITY_RANK[a.primarySeverity] - SEVERITY_RANK[b.primarySeverity]) * mul ||
            ((a.daysUnpaid ?? -1) - (b.daysUnpaid ?? -1)) * -1 ||
            a.shipment.jobNo.localeCompare(b.shipment.jobNo)
          );
        case 'jobNo':
          return a.shipment.jobNo.localeCompare(b.shipment.jobNo) * mul;
        case 'revenueInr':
          return (a.revenueInr - b.revenueInr) * mul;
        case 'grossProfitInr':
          return (a.grossProfitInr - b.grossProfitInr) * mul;
        case 'gpPct':
          return ((a.gpPct ?? -9999) - (b.gpPct ?? -9999)) * mul;
        case 'daysUnpaid':
          return ((a.daysUnpaid ?? -1) - (b.daysUnpaid ?? -1)) * mul;
      }
    });
  }, [rows, search, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredAndSorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const SortIcon = ({ col }: { col: SortKey }) =>
    sortKey !== col ? null : sortDir === 'asc' ? (
      <ArrowUp className="inline h-3 w-3" />
    ) : (
      <ArrowDown className="inline h-3 w-3" />
    );

  return (
    <Card id="exceptions-section" tabIndex={-1} className="scroll-mt-20 focus:outline-none">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Operational & Data Exceptions
            </CardTitle>
            <CardDescription>
              Jobs requiring review as of {asOfDate} · Original currencies preserved alongside INR
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search exceptions"
              placeholder="Search job #, branch, rep, lane..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-8"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_OPTIONS.map((opt) => {
            const active = category === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChangeCategory(opt.id);
                  setPage(1);
                }}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
                  active
                    ? 'border-[#0f2942] bg-[#0f2942] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent>
        {filteredAndSorted.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">No exceptions found</p>
            <p className="mt-1 text-xs text-slate-500">
              Try changing the exception pill, search term, or global filters.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-slate-200/80">
              <table className="w-full min-w-[920px] text-xs tabular-nums">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2.5 text-left">
                      <button type="button" onClick={() => toggleSort('jobNo')} className="hover:text-slate-900 cursor-pointer">
                        Job # <SortIcon col="jobNo" />
                      </button>
                    </th>
                    <th className="px-2.5 py-2.5 text-left">Branch / Rep</th>
                    <th className="px-2.5 py-2.5 text-left">Lane · Status</th>
                    <th className="px-2.5 py-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('revenueInr')} className="hover:text-slate-900 focus-visible:outline-none focus-visible:underline cursor-pointer">
                        Revenue (INR) <SortIcon col="revenueInr" />
                      </button>
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('grossProfitInr')} className="hover:text-slate-900 cursor-pointer">
                        GP (INR) <SortIcon col="grossProfitInr" />
                      </button>
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('gpPct')} className="hover:text-slate-900 cursor-pointer">
                        GP % <SortIcon col="gpPct" />
                      </button>
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <button type="button" onClick={() => toggleSort('daysUnpaid')} className="hover:text-slate-900 cursor-pointer">
                        Days Unpaid <SortIcon col="daysUnpaid" />
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-left">
                      <button type="button" onClick={() => toggleSort('severity')} className="hover:text-slate-900 cursor-pointer">
                        Flags <SortIcon col="severity" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pageRows.map((row) => {
                    const s = row.shipment;
                    return (
                      <tr key={s.jobNo} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900">{s.jobNo}</div>
                          <div className="text-[10px] text-slate-400">
                            {s.customerCode} · {s.bookingDate ? formatIsoDate(s.bookingDate) : 'Ambiguous date'}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5">
                          <div className="font-medium text-slate-800">{s.branch} ({s.zone})</div>
                          <div className="text-[10px] text-slate-500">{s.salesperson}</div>
                        </td>
                        <td className="px-2.5 py-2.5">
                          <div className="text-slate-700">
                            {s.origin} → {s.destination}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {s.mode} · {s.direction} · {s.status}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          <div className="font-medium text-slate-900">{formatInrExact(row.revenueInr)}</div>
                          {s.currency !== 'INR' && (
                            <div className="text-[10px] text-slate-500">
                              {formatNativeCurrency(s.revenue, s.currency)} ({s.currency})
                            </div>
                          )}
                        </td>
                        <td className={`px-2.5 py-2.5 text-right font-medium ${row.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}`}>
                          {formatInrExact(row.grossProfitInr)}
                        </td>
                        <td className={`px-2.5 py-2.5 text-right font-medium ${row.gpPct !== null && row.gpPct < 0 ? 'text-rose-700' : 'text-slate-700'}`}>
                          {formatPercent(row.gpPct)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">
                          {row.daysUnpaid !== null ? (
                            <span className={row.daysUnpaid > 60 ? 'font-semibold text-amber-800' : 'text-slate-600'}>
                              {row.daysUnpaid} d
                            </span>
                          ) : s.paymentDateStatus === 'ambiguous' ? (
                            <span className="text-[10px] text-slate-400">Paid (ambig.)</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex max-w-[230px] flex-wrap gap-1">
                            {row.categories.map((cat) => {
                              const meta = CATEGORY_BADGE_MAP[cat];
                              return (
                                <Badge key={cat} variant={meta.variant}>
                                  {meta.label}
                                </Badge>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Showing {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filteredAndSorted.length)} of{' '}
                {filteredAndSorted.length} exception job{filteredAndSorted.length === 1 ? '' : 's'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="px-1.5 tabular-nums">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
