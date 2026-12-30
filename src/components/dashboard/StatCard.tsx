import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatCount } from "@/lib/chartTheme";

type StatCardProps = {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: ReactNode;
  variant?: "default" | "success" | "warning";
  className?: string;
};

const variants = {
  default: "bg-card border",
  success: "bg-success-pale border-success-light/40",
  warning: "bg-amber-50 border-amber-200",
};

export function StatCard({
  title,
  value,
  subtitle,
  icon,
  variant = "default",
  className,
}: StatCardProps) {
  return (
    <Card className={cn(variants[variant], "shadow-sm", className)}>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          {title}
        </CardTitle>
        {icon && (
          <div className="w-7 h-7 rounded-md flex items-center justify-center bg-muted">
            {icon}
          </div>
        )}
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-bold">{value}</p>
        {subtitle && (
          <p className="text-xs mt-1 text-muted-foreground">{subtitle}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function KpiCard({
  label,
  value,
  count,
}: {
  label: string;
  value: string;
  count?: number;
}) {
  return (
    <Card className="min-w-0 gap-0 border border-brand-gray-200 py-0 ring-0">
      <CardContent className="@container px-3.5 py-3.5 sm:px-4 sm:py-4">
        <dl>
          <dt className="text-sm leading-5 font-semibold text-brand-gray-700">{label}</dt>
          <dd className="mt-1.5 text-[clamp(1.25rem,10cqi,1.875rem)] leading-tight font-semibold tracking-[-0.035em] text-brand-gray-900 tabular-nums [overflow-wrap:anywhere]">
            {value}
          </dd>
          {count !== undefined && (
            <dd className="mt-1.5 text-[0.8125rem] leading-5 text-brand-gray-600">{formatCount(count)} {count === 1 ? "factura" : "facturas"}</dd>
          )}
        </dl>
      </CardContent>
    </Card>
  );
}
