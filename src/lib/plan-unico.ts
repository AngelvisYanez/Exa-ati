export const PLAN_UNICO = {
  codigo: "exa-ati",
  nombre: "EXA ATI · Plan único",
  mensualCentavos: 1499,
  anualCentavos: 14990,
  rucCentavos: 799,
  iva: 15,
  pruebaDias: 15,
} as const;

export const PLANES_ATI = [
  { codigo: "ati-basico", nombre: "ATI Básico", descripcion: "Para empezar a facturar y tener tus compras al día.", mensualCentavos: 990, anualCentavos: 9900, documentos: 30, whatsapp: 0, whatsappDiario: 0 },
  { codigo: "ati-negocio", nombre: "ATI Negocio", descripcion: "Para tiendas y negocios que venden y manejan stock.", mensualCentavos: 1590, anualCentavos: 15900, documentos: 100, whatsapp: 100, whatsappDiario: 10 },
  { codigo: "ati-total", nombre: "ATI Total", descripcion: "Todo EXA ATI, con inteligencia artificial a tu lado.", mensualCentavos: 2290, anualCentavos: 22900, documentos: 200, whatsapp: 300, whatsappDiario: 30 },
] as const;

export const PLAN_ATI_RECOMENDADO = PLANES_ATI[1];
export type CodigoPlanAti = (typeof PLANES_ATI)[number]["codigo"];
export const CODIGOS_PLANES_ATI = PLANES_ATI.map(({ codigo }) => codigo);
export const CODIGOS_SUSCRIPCION_ATI = [PLAN_UNICO.codigo, ...CODIGOS_PLANES_ATI];

export function planAti(codigo: string | null | undefined) {
  return PLANES_ATI.find((plan) => plan.codigo === codigo);
}

export function esSuscripcionAti(codigo: string | null | undefined) {
  return codigo === PLAN_UNICO.codigo || Boolean(planAti(codigo));
}

export function precioUsd(centavos: number) {
  return `$${(centavos / 100).toFixed(2)}`;
}

export function desglosePlanUnico(base: number) {
  const tax = Math.round(base * PLAN_UNICO.iva / 100);
  return { amount: base + tax, amountWithoutTax: 0, amountWithTax: base, tax };
}

export function trialRegistrationHref(periodo: "mensual" | "anual" = "mensual", codigo?: CodigoPlanAti) {
  return `/registro?periodo=${periodo}${codigo ? `&plan=${codigo}` : ""}`;
}

/** Onboarding de compra: datos de la cuenta y pago del plan, sin prueba gratis. */
export function purchaseHref(periodo: "mensual" | "anual" = "mensual", codigo?: CodigoPlanAti) {
  return `/comprar?periodo=${periodo}${codigo ? `&plan=${codigo}` : ""}`;
}
