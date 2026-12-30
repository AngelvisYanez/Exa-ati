"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  CHART_VENTAS,
  CHART_COMPRAS,
  CHART_GRID,
  CHART_TICK,
  CHART_TOOLTIP_STYLE,
  formatCurrency,
  formatCurrencyCompact,
} from "@/lib/chartTheme";

export interface WeeklyPoint {
  periodo: string;
  ventas: number;
  compras: number;
}

export default function WeeklyActivityChart({ data }: { data: WeeklyPoint[] }) {
  if (!data.some(({ ventas, compras }) => ventas !== 0 || compras !== 0)) {
    return (
      <div className="flex min-h-44 items-center justify-center text-center text-sm text-brand-gray-600">
        Todavía no hay facturas de venta o compra en este período.
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} vertical={false} />
        <XAxis dataKey="periodo" tick={{ fontSize: 12, fill: CHART_TICK }} tickMargin={8} axisLine={false} tickLine={false} />
        <YAxis
          tick={{ fontSize: 11, fill: CHART_TICK }}
          axisLine={false}
          tickLine={false}
          width={51}
          tickFormatter={(v) => Math.abs(Number(v)) >= 1000 ? formatCurrencyCompact(Number(v)) : `$${v}`}
        />
        <Tooltip
          labelFormatter={(label) => `Días ${label}`}
          formatter={(value, name) => [formatCurrency(Number(value ?? 0)), name]}
          contentStyle={CHART_TOOLTIP_STYLE}
        />
        <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 13, paddingTop: 6 }} />
        <Bar dataKey="ventas" name="Ventas" fill={CHART_VENTAS} radius={[3, 3, 0, 0]} maxBarSize={30} isAnimationActive={false} />
        <Bar dataKey="compras" name="Compras" fill={CHART_COMPRAS} radius={[3, 3, 0, 0]} maxBarSize={30} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}
