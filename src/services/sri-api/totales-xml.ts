type Nodo = Record<string, unknown>;

const nodo = (valor: unknown): Nodo => (valor && typeof valor === 'object' ? (valor as Nodo) : {});
const numero = (valor: unknown): number => parseFloat(String(valor ?? '')) || 0;
const redondear = (valor: number): number => Math.round(valor * 100) / 100;

function impuestosDe(info: Nodo): Nodo[] {
  const lista = nodo(info.totalConImpuestos).totalImpuesto ?? nodo(info.impuestos).impuesto;
  return (Array.isArray(lista) ? lista : [lista]).filter(Boolean).map(nodo);
}

/**
 * Une la cabecera del comprobante con los totales que algunos XML llevan fuera de ella
 * (las liquidaciones y notas de débito que emite esta aplicación, por ejemplo). Manda la cabecera.
 */
export function cabeceraConTotales(infoDoc: unknown, raiz: unknown): Nodo {
  const { importeTotal, valorTotal, totalConImpuestos, impuestos, pagos } = nodo(raiz);
  const deRaiz = Object.entries({ importeTotal, valorTotal, totalConImpuestos, impuestos, pagos });
  return { ...Object.fromEntries(deRaiz.filter(([, valor]) => valor != null)), ...nodo(infoDoc) };
}

/** Suma el IVA (código 2) de todas las tarifas: una factura puede traer 0 % y 15 % a la vez. */
export function sumarIva(info: unknown): number {
  return redondear(
    impuestosDe(nodo(info))
      .filter((impuesto) => String(impuesto.codigo) === '2')
      .reduce((suma, impuesto) => suma + numero(impuesto.valor), 0),
  );
}

/** Totales de factura (01), liquidación (03), nota de crédito (04) y nota de débito (05). */
export function leerTotalesXml(tipo: string, infoDoc: unknown, raiz?: unknown) {
  const info = cabeceraConTotales(infoDoc, raiz);
  const subtotal = numero(info.totalSinImpuestos);
  const propina = numero(info.propina);
  const importeTotal = numero(info.importeTotal) || numero(info.valorTotal) || numero(info.valorModificacion);
  const conIva = ['01', '03', '04', '05'].includes(tipo);
  // Sin desglose de impuestos solo queda la diferencia entre el total y la base.
  const iva = !conIva
    ? 0
    : impuestosDe(info).length > 0
      ? sumarIva(info)
      : redondear(Math.max(0, importeTotal - subtotal - propina));
  return { subtotal, descuento: numero(info.totalDescuento), propina, iva, importeTotal };
}
