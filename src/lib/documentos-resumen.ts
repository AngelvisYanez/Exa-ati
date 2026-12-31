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

/** El SRI no los aceptó: hay que corregirlos y volver a emitir. Los anulados y duplicados no cuentan aquí. */
export const ESTADOS_NO_AUTORIZADOS = ["DEVUELTA", "RECHAZADO", "RECHAZADA", "NO AUTORIZADO", "NO_AUTORIZADO", "DOCUMENTO_INVALIDO"];

export const esNoAutorizado = (estado?: string) => ESTADOS_NO_AUTORIZADOS.includes(estado || "");

/** Reparte los comprobantes sin autorizar para explicar la cifra ("2 en proceso, 1 no autorizado"). */
export function detalleSinAutorizar(docs: Pick<Comprobante, "estado">[]) {
  const enEspera = docs.filter((d) => esEnEspera(d.estado)).length;
  const noAutorizados = docs.filter((d) => esNoAutorizado(d.estado)).length;
  const otros = docs.filter((d) => d.estado !== "AUTORIZADO").length - enEspera - noAutorizados;
  const partes = [
    enEspera && `${enEspera} en proceso`,
    noAutorizados && `${noAutorizados} no ${noAutorizados === 1 ? "autorizado" : "autorizados"}`,
    otros && `${otros} en otro estado`,
  ].filter(Boolean);
  return { enEspera, noAutorizados, texto: partes.join(", ") || (docs.length ? "Todo autorizado" : "Sin comprobantes") };
}

const TIPOS: Record<string, string> = {
  "01": "Factura",
  "03": "Liquidación de compra",
  "04": "Nota de crédito",
  "05": "Nota de débito",
  "06": "Guía de remisión",
  "07": "Retención",
};

export const tipoComprobante = (doc: Pick<Comprobante, "tipoComprobante">) =>
  TIPOS[doc.tipoComprobante || "01"] ?? doc.tipoComprobante;

/** 001-001-000000420; la serie puede llegar con o sin guion. */
export function numeroComprobante(doc: Pick<Comprobante, "serie" | "secuencial">) {
  const serie = (doc.serie ?? "").replace(/^(\d{3})-?(\d{3})$/, "$1-$2");
  const secuencial = doc.secuencial ?? "";
  if (!serie || secuencial.includes("-")) return secuencial || "Sin número";
  return secuencial ? `${serie}-${secuencial}` : serie;
}

/** La otra empresa o persona del comprobante, vista desde el RUC activo. */
export function contraparte(
  doc: Pick<Comprobante, "emisor" | "receptorRazonSocial" | "receptorIdentificacion">,
  activeRuc: string | null | undefined
) {
  const emitido = doc.emisor?.ruc === activeRuc;
  return emitido
    ? { emitido, nombre: doc.receptorRazonSocial || "Consumidor final", identificacion: doc.receptorIdentificacion || "—" }
    : { emitido, nombre: doc.emisor?.razonSocial || "Proveedor", identificacion: doc.emisor?.ruc || "—" };
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** La fecha de emisión es un día, sin hora: se lee del texto para que la zona horaria no la mueva. */
const partesFecha = (doc: Pick<Comprobante, "fechaEmision">) =>
  /^(\d{4})-(\d{2})-(\d{2})/.exec(doc.fechaEmision ?? "")?.slice(1);

export function fechaEmision(doc: Pick<Comprobante, "fechaEmision">) {
  const partes = partesFecha(doc);
  return partes ? `${partes[2]}/${partes[1]}/${partes[0]}` : "—";
}

export function fechaCorta(doc: Pick<Comprobante, "fechaEmision">) {
  const partes = partesFecha(doc);
  return partes ? `${Number(partes[2])} ${MESES[Number(partes[1]) - 1]}` : "Sin fecha";
}
