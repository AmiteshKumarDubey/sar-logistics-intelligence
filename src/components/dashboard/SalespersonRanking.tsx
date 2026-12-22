import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpDown, Trophy } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatInrAxis, formatInrCompact, formatInrExact, formatNumber, formatPercent } from '@/lib/format';
import { pluralize } from '@/lib/insights';
import type { DimensionMetrics } from '@/types/shipment';

interface SalespersonRankingProps {
  metrics: DimensionMetrics[];
  sortBy: 'revenue' | 'gp';
  onChangeSort: (sort: 'revenue' | 'gp') => void;
}

export function SalespersonRanking({
  metrics,
  sortBy,
  onChangeSort,
}: SalespersonRankingProps) {
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const top10 = useMemo(() => metrics.slice(0, 10), [metrics]);
  const totalPages = Math.max(1, Math.ceil(metrics.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = metrics.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-amber-600" />
            Salesperson Performance Ranking
          </CardTitle>
          <CardDescription>
            {pluralize(metrics.length, 'canonical salesperson', 'canonical salespeople')} (Mumbai aliases consolidated from 8 → 2)
          </CardDescription>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
          <ArrowUpDown className="ml-1.5 h-3 w-3 text-slate-400" />
          <button
            type="button"
            aria-pressed={sortBy === 'revenue'}
            onClick={() => {
              onChangeSort('revenue');
              setPage(1);
            }}
            className={`rounded-md px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
              sortBy === 'revenue'
                ? 'bg-[#0f2942] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Revenue
          </button>
          <button
            type="button"
            aria-pressed={sortBy === 'gp'}
            onClick={() => {
              onChangeSort('gp');
              setPage(1);
            }}
            className={`rounded-md px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
              sortBy === 'gp'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            By Gross Profit
          </button>
        </div>
      </CardHeader>

      <CardContent>
        {metrics.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            No salesperson records match the current filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Top 10 Bar Chart */}
            <div className="lg:col-span-5">
              <div className="mb-2 text-[11px] font-medium text-slate-500">
                Top {top10.length} by {sortBy === 'revenue' ? 'Revenue (INR)' : 'Gross Profit (INR)'}
              </div>
              <div className="h-[310px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={top10}
                    layout="vertical"
                    margin={{ top: 2, right: 14, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e2e8f0" />
                    <XAxis
                      type="number"
                      tickFormatter={(v) => formatInrAxis(Number(v))}
                      tick={{ fill: '#64748b', fontSize: 10 }}
                      axisLine={{ stroke: '#cbd5e1' }}
                      tickLine={false}
                    />
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="square"
                      iconSize={8}
                      wrapperStyle={{ fontSize: 11, paddingBottom: 6 }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={108}
                      tick={{ fill: '#334155', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#f1f5f9' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload as DimensionMetrics;
                        return (
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] shadow-lg tabular-nums">
                            <div className="font-semibold text-slate-900">{d.name}</div>
                            <div className="text-[10px] text-slate-500">{d.subtitle}</div>
                            <div className="mt-1 space-y-0.5 text-slate-600">
                              <div>Revenue: <strong className="text-slate-900">{formatInrExact(d.revenueInr)}</strong></div>
                              <div>Gross Profit: <strong className={d.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}>{formatInrExact(d.grossProfitInr)}</strong></div>
                              <div>GP %: <strong>{formatPercent(d.gpPct)}</strong> · Jobs: <strong>{d.jobs}</strong></div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey={sortBy === 'revenue' ? 'revenueInr' : 'grossProfitInr'}
                      name={sortBy === 'revenue' ? 'Revenue' : 'Gross Profit'}
                      fill={sortBy === 'revenue' ? '#0f2942' : '#0d9488'}
                      radius={[0, 4, 4, 0]}
                      barSize={16}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Full Paginated Ranking Table */}
            <div className="flex flex-col justify-between lg:col-span-7">
              <div className="overflow-x-auto rounded-lg border border-slate-200/80">
                <table className="w-full text-xs tabular-nums">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                    <tr>
                      <th className="px-2.5 py-2.5 text-left">#</th>
                      <th className="px-2.5 py-2.5 text-left">Salesperson</th>
                      <th className="px-2 py-2.5 text-right">Jobs</th>
                      <th className="px-2.5 py-2.5 text-right">Revenue (INR)</th>
                      <th className="px-2.5 py-2.5 text-right">GP (INR)</th>
                      <th className="px-2.5 py-2.5 text-right">GP %</th>
                      <th className="px-2.5 py-2.5 text-right">&gt;60d</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageRows.map((sp, idx) => {
                      const rank = (safePage - 1) * pageSize + idx + 1;
                      return (
                        <tr key={sp.name} className="hover:bg-slate-50/80">
                          <td className="px-2.5 py-2 font-semibold text-slate-400">{rank}</td>
                          <td className="px-2.5 py-2">
                            <div className="font-medium text-slate-900">{sp.name}</div>
                            <div className="text-[10px] text-slate-500">{sp.subtitle}</div>
                          </td>
                          <td className="px-2 py-2 text-right text-slate-600">{formatNumber(sp.jobs)}</td>
                          <td className="px-2.5 py-2 text-right font-medium text-slate-900">
                            {formatInrCompact(sp.revenueInr)}
                          </td>
                          <td className={`px-2.5 py-2 text-right font-medium ${sp.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}`}>
                            {formatInrCompact(sp.grossProfitInr)}
                          </td>
                          <td className="px-2.5 py-2 text-right text-slate-700">
                            {formatPercent(sp.gpPct)}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            {sp.unpaidOver60Days > 0 ? (
                              <span className="font-medium text-amber-800">{sp.unpaidOver60Days}</span>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                <span>
                  Showing {(safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, metrics.length)} of {metrics.length}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded border border-slate-200 px-2 py-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
