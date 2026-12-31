"use client";

import {
  BarChart,
  Bar,
  XAxis,
  LabelList,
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
} from "@/lib/chartTheme";

export interface WeeklyPoint {
  periodo: string;
  ventas: number;
  compras: number;
}

const etiqueta = (valor: unknown) => {
  const v = Number(valor ?? 0);
  if (!v) return "";
  return Math.abs(v) >= 1000
    ? `${(v / 1000).toLocaleString("es-EC", { maximumFractionDigits: 1 })}k`
    : v.toLocaleString("es-EC", { maximumFractionDigits: 0 });
};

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
      <BarChart data={data} margin={{ top: 22, right: 0, left: 0, bottom: 0 }} barGap={6}>
        <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID} vertical={false} />
        <XAxis dataKey="periodo" tick={{ fontSize: 12, fill: CHART_TICK }} tickMargin={8} axisLine={false} tickLine={false} />
        <Tooltip
          labelFormatter={(label) => `Días ${label}`}
          formatter={(value, name) => [formatCurrency(Number(value ?? 0)), name]}
          contentStyle={CHART_TOOLTIP_STYLE}
        />
        <Legend itemSorter={null} iconType="square" iconSize={10} wrapperStyle={{ fontSize: 13, paddingTop: 6 }}
          formatter={(nombre) => <span style={{ color: CHART_TICK }}>{nombre}</span>} />
        <Bar dataKey="ventas" name="Ventas" fill={CHART_VENTAS} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
          <LabelList dataKey="ventas" position="top" formatter={etiqueta} fill={CHART_TICK} fontSize={12} />
        </Bar>
        <Bar dataKey="compras" name="Compras" fill={CHART_COMPRAS} radius={[4, 4, 0, 0]} maxBarSize={44} isAnimationActive={false}>
          <LabelList dataKey="compras" position="top" formatter={etiqueta} fill={CHART_TICK} fontSize={12} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
