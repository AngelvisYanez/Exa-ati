import { getPlanPrice, type PlanDefinition, type PlanPeriod } from "./plans";
import type { ModuleCode } from "./modules-catalog";

export const PLAN_FEATURES = [
  { id: "facturacion", label: "Facturación electrónica", modules: ["emitir"] },
  { id: "inventario", label: "Inventario", modules: ["inventario"] },
  { id: "contabilidad", label: "Contabilidad", modules: ["contabilidad"] },
  { id: "sri-ats", label: "Sincronización SRI y ATS", modules: ["comprobantes", "declaraciones"] },
  { id: "nomina", label: "Nómina", modules: ["nomina"] },
] as const satisfies readonly { id: string; label: string; modules: readonly ModuleCode[] }[];

export type PlanFeature = (typeof PLAN_FEATURES)[number]["id"];

export interface PublicPlan {
  codigo: string;
  nombre: string;
  descripcion: string;
  maxEmpresas: number;
  precioMensual: number;
  precioAnual: number | null;
  moneda: string;
  modulosCount: number;
  funciones: PlanFeature[];
}

export function toPublicPlan(plan: PlanDefinition): PublicPlan {
  return {
    codigo: plan.codigo,
    nombre: plan.nombre,
    descripcion: plan.descripcion,
    maxEmpresas: plan.maxEmpresas,
    precioMensual: plan.precioMensual,
    precioAnual: plan.precioAnual,
    moneda: plan.moneda,
    modulosCount: plan.modulos.length,
    funciones: PLAN_FEATURES.filter((feature) =>
      feature.modules.every((module) => plan.modulos.includes(module)),
    ).map((feature) => feature.id),
  };
}

export function recommendPlan(
  plans: readonly PublicPlan[],
  companies: number,
  features: readonly PlanFeature[],
  period: PlanPeriod,
): PublicPlan | undefined {
  let recommendation: PublicPlan | undefined;
  let lowestPrice = Infinity;

  for (const plan of plans) {
    const price = getPlanPrice(plan, period);
    if (
      plan.maxEmpresas >= companies &&
      price > 0 &&
      price < lowestPrice &&
      features.every((feature) => plan.funciones.includes(feature))
    ) {
      recommendation = plan;
      lowestPrice = price;
    }
  }

  return recommendation;
}
