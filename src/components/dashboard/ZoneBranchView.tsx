import { useState } from 'react';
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatInrAxis, formatInrCompact, formatInrExact, formatNumber, formatPercent } from '@/lib/format';
import { pluralize } from '@/lib/insights';
import type { DimensionMetrics } from '@/types/shipment';

interface ZoneBranchViewProps {
  zoneMetrics: DimensionMetrics[];
  branchMetrics: DimensionMetrics[];
}

export function ZoneBranchView({ zoneMetrics, branchMetrics }: ZoneBranchViewProps) {
  const [branchView, setBranchView] = useState<'chart' | 'table'>('chart');

  if (zoneMetrics.length === 0) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-medium text-slate-700">No zone or branch data</p>
        <p className="mt-1 text-xs text-slate-500">
          Adjust or reset your dashboard filters to view regional performance.
        </p>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Zone Comparison */}
      <Card className="xl:col-span-5">
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle>Zone Performance</CardTitle>
            <CardDescription>Revenue, Gross Profit & job share across zones</CardDescription>
          </div>
          <Badge variant="outline">{pluralize(zoneMetrics.length, 'zone')}</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={zoneMetrics} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatInrAxis(Number(v))}
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={48}
                />
                <Legend
                  verticalAlign="top"
                  align="right"
                  iconType="square"
                  iconSize={8}
                  wrapperStyle={{ fontSize: 11, paddingBottom: 8 }}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as DimensionMetrics;
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] shadow-lg tabular-nums">
                        <div className="font-semibold text-slate-900">{d.name} Zone</div>
                        <div className="mt-1 space-y-0.5 text-slate-600">
                          <div>Revenue: <strong className="text-slate-900">{formatInrExact(d.revenueInr)}</strong></div>
                          <div>Gross Profit: <strong className={d.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}>{formatInrExact(d.grossProfitInr)}</strong></div>
                          <div>GP %: <strong className="text-slate-900">{formatPercent(d.gpPct)}</strong> · Jobs: <strong>{d.jobs}</strong></div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="revenueInr" name="Revenue" fill="#0f2942" radius={[4, 4, 0, 0]} maxBarSize={38} />
                <Bar dataKey="grossProfitInr" name="Gross Profit" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead className="border-y border-slate-100 bg-slate-50/70 text-[10px] font-semibold text-slate-500 uppercase">
                <tr>
                  <th className="px-2.5 py-2 text-left">Zone</th>
                  <th className="px-2 py-2 text-right">Jobs</th>
                  <th className="px-2 py-2 text-right">Revenue (INR)</th>
                  <th className="px-2 py-2 text-right">GP (INR)</th>
                  <th className="px-2.5 py-2 text-right">GP %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {zoneMetrics.map((z) => (
                  <tr key={z.name} className="hover:bg-slate-50/80">
                    <td className="px-2.5 py-2 font-medium text-slate-900">{z.name}</td>
                    <td className="px-2 py-2 text-right text-slate-600">{formatNumber(z.jobs)}</td>
                    <td className="px-2 py-2 text-right font-medium text-slate-800">{formatInrCompact(z.revenueInr)}</td>
                    <td className={`px-2 py-2 text-right font-medium ${z.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}`}>
                      {formatInrCompact(z.grossProfitInr)}
                    </td>
                    <td className="px-2.5 py-2 text-right text-slate-700">{formatPercent(z.gpPct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Branch Comparison */}
      <Card className="xl:col-span-7">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
          <div>
            <CardTitle>Branch Comparison</CardTitle>
            <CardDescription>
              Ranked by Revenue · Pune mismatch normalized to West
            </CardDescription>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
            <button
              type="button"
              aria-pressed={branchView === 'chart'}
              onClick={() => setBranchView('chart')}
              className={`rounded-md px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
                branchView === 'chart'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Chart
            </button>
            <button
              type="button"
              aria-pressed={branchView === 'table'}
              onClick={() => setBranchView('table')}
              className={`rounded-md px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f2942]/30 cursor-pointer ${
                branchView === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Table
            </button>
          </div>
        </CardHeader>
        <CardContent>
          {branchView === 'chart' ? (
            <div className="h-[372px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={branchMetrics}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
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
                    width={92}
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
                          <div className="font-semibold text-slate-900">
                            {d.name} <span className="font-normal text-slate-500">({d.zone})</span>
                          </div>
                          <div className="mt-1 space-y-0.5 text-slate-600">
                            <div>Revenue: <strong className="text-slate-900">{formatInrExact(d.revenueInr)}</strong></div>
                            <div>Gross Profit: <strong className={d.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}>{formatInrExact(d.grossProfitInr)}</strong></div>
                            <div>GP %: <strong>{formatPercent(d.gpPct)}</strong> · Jobs: <strong>{d.jobs}</strong></div>
                            <div>Unpaid &gt;60d: <strong>{d.unpaidOver60Days}</strong> · Neg margin: <strong>{d.negativeMarginJobs}</strong></div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="revenueInr" name="Revenue" fill="#0f2942" radius={[0, 4, 4, 0]} barSize={13} />
                  <Bar dataKey="grossProfitInr" name="Gross Profit" fill="#0d9488" radius={[0, 4, 4, 0]} barSize={10} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="max-h-[372px] overflow-auto rounded-lg border border-slate-200/80">
              <table className="w-full text-xs tabular-nums">
                <thead className="sticky top-0 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2.5 text-left">Branch</th>
                    <th className="px-2 py-2.5 text-left">Zone</th>
                    <th className="px-2 py-2.5 text-right">Jobs</th>
                    <th className="px-2 py-2.5 text-right">Revenue (INR)</th>
                    <th className="px-2 py-2.5 text-right">GP (INR)</th>
                    <th className="px-2 py-2.5 text-right">GP %</th>
                    <th className="px-3 py-2.5 text-right">&gt;60d</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {branchMetrics.map((b) => (
                    <tr key={b.name} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2 font-medium text-slate-900">{b.name}</td>
                      <td className="px-2 py-2 text-slate-500">{b.zone}</td>
                      <td className="px-2 py-2 text-right text-slate-600">{formatNumber(b.jobs)}</td>
                      <td className="px-2 py-2 text-right font-medium text-slate-900">{formatInrCompact(b.revenueInr)}</td>
                      <td className={`px-2 py-2 text-right font-medium ${b.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}`}>
                        {formatInrCompact(b.grossProfitInr)}
                      </td>
                      <td className="px-2 py-2 text-right text-slate-700">{formatPercent(b.gpPct)}</td>
                      <td className="px-3 py-2 text-right">
                        {b.unpaidOver60Days > 0 ? (
                          <span className="font-medium text-amber-800">{b.unpaidOver60Days}</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
