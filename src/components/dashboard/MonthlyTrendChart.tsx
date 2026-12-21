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
import { formatInrAxis, formatInrExact, formatPercent } from '@/lib/format';
import type { MonthlyMetric } from '@/types/shipment';

interface MonthlyTrendChartProps {
  data: MonthlyMetric[];
  ambiguousExcludedFromTrend: number;
}

export function MonthlyTrendChart({
  data,
  ambiguousExcludedFromTrend,
}: MonthlyTrendChartProps) {
  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle>Monthly Revenue & Gross Profit</CardTitle>
          <CardDescription>
            Resolved booking months only
            {ambiguousExcludedFromTrend > 0
              ? ` · ${ambiguousExcludedFromTrend} ambiguous booking date${ambiguousExcludedFromTrend === 1 ? '' : 's'} omitted from bars`
              : ''}
          </CardDescription>
        </div>
        <Badge variant="outline">{data.length} month{data.length === 1 ? '' : 's'}</Badge>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-52 items-center justify-center text-xs text-slate-500">
            No resolved monthly bookings match the current filters.
          </div>
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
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
                    const d = payload[0].payload as MonthlyMetric;
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] shadow-lg tabular-nums">
                        <div className="font-semibold text-slate-900">{d.label}</div>
                        <div className="mt-1 space-y-0.5 text-slate-600">
                          <div>Revenue: <strong className="text-slate-900">{formatInrExact(d.revenueInr)}</strong></div>
                          <div>Gross Profit: <strong className={d.grossProfitInr < 0 ? 'text-rose-700' : 'text-teal-700'}>{formatInrExact(d.grossProfitInr)}</strong></div>
                          <div>GP %: <strong>{formatPercent(d.gpPct)}</strong> · Jobs: <strong>{d.jobs}</strong></div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="revenueInr" name="Revenue" fill="#0f2942" radius={[4, 4, 0, 0]} maxBarSize={48} />
                <Bar dataKey="grossProfitInr" name="Gross Profit" fill="#0d9488" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
