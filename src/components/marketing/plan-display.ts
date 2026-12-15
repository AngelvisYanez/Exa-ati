import type { PlanPeriod } from "@/lib/plans";

const usd = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatPlanPrice(price: number) {
  return usd.format(price);
}

export function planRegistrationHref(code: string, period: PlanPeriod) {
  return `/comprar?plan=${encodeURIComponent(code)}&periodo=${period}`;
}
