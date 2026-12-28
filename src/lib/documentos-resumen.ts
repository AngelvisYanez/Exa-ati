import type { Comprobante } from "@/lib/sriClient";

/** Estados que siguen esperando respuesta del SRI. */
export const ESTADOS_EN_ESPERA = ["PENDIENTE", "FIRMADO", "EN_PROCESO", "EN PROCESO", "PPR", "TIMEOUT_SRI"];

export const esEnEspera = (estado?: string) => ESTADOS_EN_ESPERA.includes(estado || "PENDIENTE");

type Doc = Pick<Comprobante, "tipoComprobante" | "estado" | "importeTotal" | "emisor">;

/** Ventas y compras cuentan solo facturas, igual que el panel; las notas de crédito y demás se ven en la lista. */
export function resumirDocumentos(docs: Doc[], activeRuc: string | null | undefined) {
  const facturas = docs.filter((d) => d.tipoComprobante === "01");
  const sumar = (lista: Doc[]) => lista.reduce((suma, d) => suma + (d.importeTotal || 0), 0);
  return {
    ventas: sumar(facturas.filter((d) => d.emisor?.ruc === activeRuc)),
    compras: sumar(facturas.filter((d) => d.emisor?.ruc !== activeRuc)),
    retenciones: docs.filter((d) => d.tipoComprobante === "07").length,
    noAutorizados: docs.filter((d) => d.estado !== "AUTORIZADO").length,
  };
}
