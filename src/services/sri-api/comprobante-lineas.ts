import { xmlBuilder } from './xml-builder';

export type LineaComprobante = {
  linea: number;
  codigo: string;
  codigoAuxiliar: string;
  descripcion: string;
  cantidad: number;
  /** Valor de la línea después de descuentos, sin impuestos. */
  neto: number;
  /** ICE, IRBPNR y otros impuestos distintos del IVA: encarecen el costo de compra. */
  otrosImpuestos: number;
  ivaPorcentaje: number;
};

type Nodo = Record<string, unknown>;
const IVA = '2';

const lista = (value: unknown): Nodo[] => (Array.isArray(value) ? value : [value]).filter((v): v is Nodo => !!v && typeof v === 'object');
const nodo = (value: unknown): Nodo => (value && typeof value === 'object' ? value as Nodo : {});
const texto = (value: unknown): string => String((value && typeof value === 'object' ? (value as Nodo)._ : value) ?? '').trim();
const numero = (value: unknown): number => {
  const parsed = Number(texto(value));
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Líneas de una factura o nota de crédito. Devuelve [] si el XML es de otro tipo o no tiene detalle. */
export async function leerLineasXml(xml: string): Promise<LineaComprobante[]> {
  let raiz = await xmlBuilder.parseXml<Nodo>(xml);
  const interno = nodo(raiz.autorizacion).comprobante;
  if (interno) raiz = typeof interno === 'string' ? await xmlBuilder.parseXml<Nodo>(interno) : nodo(interno);

  const documento = nodo(raiz.factura ?? raiz.notaCredito);
  const info = nodo(documento.infoFactura ?? documento.infoNotaCredito);
  const lineas = lista(nodo(documento.detalles).detalle).map((detalle, indice) => {
    const impuestos = lista(nodo(detalle.impuestos).impuesto);
    return {
      linea: indice + 1,
      // Las notas de crédito usan codigoInterno.
      codigo: texto(detalle.codigoPrincipal) || texto(detalle.codigoInterno),
      codigoAuxiliar: texto(detalle.codigoAuxiliar) || texto(detalle.codigoAdicional),
      descripcion: texto(detalle.descripcion),
      cantidad: numero(detalle.cantidad),
      neto: numero(detalle.precioTotalSinImpuesto),
      otrosImpuestos: impuestos.filter((i) => texto(i.codigo) !== IVA).reduce((suma, i) => suma + numero(i.valor), 0),
      ivaPorcentaje: numero(impuestos.find((i) => texto(i.codigo) === IVA)?.tarifa),
    };
  });

  // Un descuento global baja el total del documento pero no el de las líneas: se reparte en proporción.
  const suma = lineas.reduce((total, { neto }) => total + neto, 0);
  const total = numero(info.totalSinImpuestos);
  if (total <= 0 || suma - total <= 0.01 * Math.max(1, lineas.length)) return lineas;
  return lineas.map((linea) => ({ ...linea, neto: linea.neto * (total / suma) }));
}
