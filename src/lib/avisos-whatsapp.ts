import { planAti } from "./plan-unico";

/**
 * Avisos que EXA ATI puede enviar por WhatsApp y planes que los incluyen.
 * Un plan que no es de la línea ATI (suscripciones antiguas) recibe todos.
 */
export const AVISOS_WHATSAPP = [
  {
    codigo: "descargas",
    nombre: "Descargas de comprobantes del SRI",
    detalle: "Cuando termina o falla una descarga.",
    planes: ["ati-negocio", "ati-total"],
    predeterminado: true,
  },
  {
    codigo: "firma",
    nombre: "Firma electrónica por vencer",
    detalle: "A 30, 15 y 7 días del vencimiento, y cuando vence.",
    planes: ["ati-negocio", "ati-total"],
    predeterminado: true,
  },
  {
    codigo: "comprobantes-error",
    nombre: "Comprobantes rechazados o sin respuesta del SRI",
    detalle: "Cuando el SRI devuelve un comprobante o no lo autoriza en 24 horas.",
    planes: ["ati-negocio", "ati-total"],
    predeterminado: true,
  },
  {
    codigo: "iva",
    nombre: "IVA por declarar",
    detalle: "Una vez al mes, si el período tiene IVA a pagar.",
    planes: ["ati-total"],
    predeterminado: true,
  },
  {
    codigo: "riesgo",
    nombre: "Alertas de riesgo tributario alto",
    detalle: "Una vez al mes, si la auditoría encuentra riesgos altos.",
    planes: ["ati-total"],
    predeterminado: true,
  },
  {
    codigo: "autorizados",
    nombre: "Comprobantes autorizados",
    detalle: "Cada comprobante que emites y el SRI autoriza. Puede gastar el cupo rápido.",
    planes: ["ati-total"],
    predeterminado: false,
  },
] as const;

export type AvisoWhatsApp = (typeof AVISOS_WHATSAPP)[number]["codigo"];

const CODIGOS = AVISOS_WHATSAPP.map((aviso) => aviso.codigo) as readonly string[];
export const esAvisoWhatsApp = (valor: unknown): valor is AvisoWhatsApp => typeof valor === "string" && CODIGOS.includes(valor);

/** Tope diario para suscripciones que no son de la línea ATI. */
const TOPE_DIARIO_SIN_PLAN = 30;

/** Avisos que incluye el plan. */
export function avisosDelPlan(planCodigo: string | null | undefined): AvisoWhatsApp[] {
  const plan = planAti(planCodigo);
  if (plan && plan.whatsapp === 0) return [];
  return AVISOS_WHATSAPP
    .filter((aviso) => !plan || (aviso.planes as readonly string[]).includes(plan.codigo))
    .map((aviso) => aviso.codigo);
}

/** Máximo de avisos por WhatsApp al día que permite el plan. */
export function topeDiarioPlan(planCodigo: string | null | undefined): number {
  const plan = planAti(planCodigo);
  return plan ? plan.whatsappDiario : TOPE_DIARIO_SIN_PLAN;
}

/** Plan con WhatsApp que incluye el aviso, para sugerir una mejora. */
export function planQueIncluye(aviso: AvisoWhatsApp): string | null {
  const codigo = AVISOS_WHATSAPP.find((a) => a.codigo === aviso)?.planes[0];
  return planAti(codigo)?.nombre ?? null;
}

export type PreferenciasAvisos = {
  /** Lista guardada separada por comas; null si la empresa nunca eligió (se usan los predeterminados). */
  whatsapp_avisos?: string | null;
  /** Interruptores anteriores, respetados mientras no haya una lista guardada. */
  whatsapp_notif_documentos?: boolean | null;
  whatsapp_notif_generacion?: boolean | null;
};

/** Avisos que la empresa recibe: los elegidos que su plan incluye. */
export function avisosActivos(pref: PreferenciasAvisos | null | undefined, planCodigo: string | null | undefined): AvisoWhatsApp[] {
  const incluidos = avisosDelPlan(planCodigo);
  if (pref?.whatsapp_avisos !== null && pref?.whatsapp_avisos !== undefined) {
    const elegidos = pref.whatsapp_avisos.split(",").map((c) => c.trim());
    return incluidos.filter((codigo) => elegidos.includes(codigo));
  }
  return incluidos.filter((codigo) => {
    if (codigo === "descargas") return pref?.whatsapp_notif_documentos ?? true;
    if (codigo === "riesgo") return pref?.whatsapp_notif_generacion ?? true;
    return AVISOS_WHATSAPP.find((a) => a.codigo === codigo)!.predeterminado;
  });
}
