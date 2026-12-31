import type { CSSProperties } from "react";

export const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"] as const;
export const CHART_VENTAS = "var(--chart-1)";
export const CHART_COMPRAS = "var(--barra)";
export const CHART_POSITIVO = "var(--success)";
export const CHART_NEGATIVO = "var(--chart-1)";
export const CHART_GRID = "var(--brand-gray-100)";
export const CHART_TICK = "var(--brand-gray-600)";

export const CHART_TOOLTIP_STYLE: CSSProperties = {
  borderRadius: 8,
  border: "1px solid var(--border)",
  fontSize: 12,
  boxShadow: "0 2px 10px rgba(26, 26, 24, 0.08)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
};

export function formatCurrency(v: number): string {
  return `$${v.toLocaleString("es-EC", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCurrencyCompact(v: number): string {
  return `$${(v / 1000).toFixed(0)}k`;
}

export function formatCount(v: number): string {
  return v.toLocaleString("es-EC");
}
