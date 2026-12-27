/** Ganancia bruta estimada: líneas vendidas sin impuestos menos el último costo registrado hasta la fecha de cada venta. */
import { db } from './db';
import { hoyEcuador, perfilEmisor, rangoMes, tramo, type IssuerProfile, type Range } from './assistant-insights';
import { AssistantError } from './assistant-access';
import { exigirCostos } from './compras';
import { resumirGastos } from './gastos';
import { operacionDisponible } from './operacion-diaria';
import { leerLineasXml } from './comprobante-lineas';
import { resolveComprobanteXml } from './comprobante-xml-resolver';

const MAX_EXTRACCION = 300;
const PARALELO = 10;
const MAX_PRODUCTOS = 10;
const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });
const porcentaje = (parte: number, total: number) => total > 0 ? `${(Math.round((parte / total) * 1000) / 10).toLocaleString('es-EC')} %` : '—';

/** Mismo criterio que las ventas del asistente: autorizadas y, en producción, sin documentos de prueba. */
function ventasEmitidas(emisor: IssuerProfile, tenantId: string, { desde, hasta }: Range) {
  const sinPruebas = String(emisor.ambiente) === '2' ? "AND (c.ambiente IS NULL OR c.ambiente <> '1')" : '';
  return {
    where: `c.tenant_id = $1 AND c.emisor_ruc = $2 AND c.tipo IN ('01', '04') AND c.estado IN ('AUTORIZADO', 'PROCESADO')
      AND c.fecha_emision >= $3 AND c.fecha_emision <= $4 ${sinPruebas}`,
    params: [tenantId, emisor.ruc, desde, hasta],
  };
}

async function guardarLineas(tenantId: string, id: string, clave: string): Promise<void> {
  const xml = await resolveComprobanteXml(clave, { comprobanteId: id, fetchFromSri: false });
  const lineas = xml ? await leerLineasXml(xml) : [];
  if (!lineas.length) return;
  const params: unknown[] = [];
  const valores = lineas.map((l) => {
    const campos = [id, l.linea, tenantId, l.codigo.slice(0, 50), l.descripcion.slice(0, 500), l.cantidad, Number(l.neto.toFixed(6))];
    return `(${campos.map((campo) => `$${params.push(campo)}`).join(',')})`;
  });
  await db.query(`INSERT INTO comprobante_lineas (comprobante_id, linea, tenant_id, codigo, descripcion, cantidad, total_sin_impuesto) VALUES ${valores.join(',')}`, params);
}

/** Extrae el detalle de las ventas que aún no lo tienen. No consulta al SRI: usa los XML guardados. */
async function extraerPendientes(tenantId: string, { where, params }: ReturnType<typeof ventasEmitidas>) {
  const pendientes = await db.queryAll<{ id: string; clave_acceso: string }>(
    `SELECT c.id, c.clave_acceso FROM comprobantes c WHERE ${where}
     AND NOT EXISTS (SELECT 1 FROM comprobante_lineas l WHERE l.comprobante_id = c.id)
     ORDER BY c.fecha_emision DESC, c.id LIMIT ${MAX_EXTRACCION}`, params,
  );
  for (let i = 0; i < pendientes.length; i += PARALELO) {
    // Un XML dañado o guardado a la vez por otra consulta no debe impedir el resto; lo que falte se cuenta después.
    await Promise.allSettled(pendientes.slice(i, i + PARALELO).map(({ id, clave_acceso }) => guardarLineas(tenantId, id, clave_acceso)));
  }
}

type Fila = { producto: string; cantidad: number; ventas: number; costo: number | null };

export async function calcularGanancia(tenantId: string, emisor: IssuerProfile, rango: Range) {
  await exigirCostos();
  const ventas = ventasEmitidas(emisor, tenantId, rango);
  await extraerPendientes(tenantId, ventas);

  const conteo = await db.queryOne<{ total: string | number; sin_detalle: string | number | null }>(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN EXISTS (SELECT 1 FROM comprobante_lineas l WHERE l.comprobante_id = c.id) THEN 0 ELSE 1 END) AS sin_detalle
     FROM comprobantes c WHERE ${ventas.where}`, ventas.params,
  );
  // Las notas de crédito restan venta y costo. Una línea sin costo vigente queda aparte, nunca como costo cero.
  const filas = await db.queryAll<{ producto: string; con_costo: number; cantidad: string | number; ventas: string | number; costo: string | number | null }>(
    `SELECT MAX(v.producto) AS producto, v.con_costo, SUM(v.cantidad) AS cantidad, SUM(v.ventas) AS ventas, SUM(v.cantidad * v.costo) AS costo
     FROM (
       SELECT d.referencia, d.producto, d.cantidad, d.ventas, d.costo, CASE WHEN d.costo IS NULL THEN 0 ELSE 1 END AS con_costo
       FROM (
         SELECT COALESCE(p.codigo, l.codigo) AS referencia, COALESCE(p.nombre, l.descripcion) AS producto,
           CASE WHEN c.tipo = '04' THEN -l.cantidad ELSE l.cantidad END AS cantidad,
           CASE WHEN c.tipo = '04' THEN -l.total_sin_impuesto ELSE l.total_sin_impuesto END AS ventas,
           (SELECT k.costo_unitario FROM producto_costos k
             WHERE k.tenant_id = c.tenant_id AND k.producto_id = p.id AND k.fecha <= c.fecha_emision
             ORDER BY k.fecha DESC, k.created_at DESC LIMIT 1) AS costo
         FROM comprobantes c
         JOIN comprobante_lineas l ON l.comprobante_id = c.id
         LEFT JOIN productos p ON p.tenant_id = c.tenant_id AND p.codigo = l.codigo
         WHERE ${ventas.where}
       ) d
     ) v GROUP BY v.referencia, v.con_costo`, ventas.params,
  );
  const detalle = filas.map((f): Fila => ({ producto: f.producto, cantidad: Number(f.cantidad), ventas: Number(f.ventas), costo: Number(f.con_costo) ? Number(f.costo) : null }));
  const conCosto = detalle.filter((f): f is Fila & { costo: number } => f.costo !== null);
  const sumar = (items: Fila[], campo: (f: Fila) => number) => items.reduce((total, f) => total + campo(f), 0);
  return {
    documentos: Number(conteo?.total ?? 0),
    sinDetalle: Number(conteo?.sin_detalle ?? 0),
    ventas: sumar(detalle, (f) => f.ventas),
    ventasConCosto: sumar(conCosto, (f) => f.ventas),
    costo: sumar(conCosto, (f) => f.costo ?? 0),
    productos: conCosto.sort((a, b) => (b.ventas - b.costo) - (a.ventas - a.costo)),
  };
}

export async function consultarGanancia(tenantId: string, issuer: { id: string; ruc: string }, { periodo }: { periodo?: string }, hoy = hoyEcuador(), { conGastos = false } = {}) {
  const mes = periodo ?? hoy.slice(0, 7);
  if (mes > hoy.slice(0, 7)) throw new AssistantError(422, 'Elige un mes que ya haya empezado.');
  const rango = rangoMes(mes, mes === hoy.slice(0, 7) ? Number(hoy.slice(8)) : 31);
  const r = await calcularGanancia(tenantId, await perfilEmisor(tenantId, issuer), rango);
  if (!r.documentos) return { text: `No hay ventas autorizadas del ${tramo(rango)}.`, data: { data: [] } };

  const ganancia = r.ventasConCosto - r.costo;
  const sinCosto = r.ventas - r.ventasConCosto;
  const falta = [
    Math.abs(sinCosto) >= 0.01 ? `${usd.format(sinCosto)} en ventas no tienen costo registrado a su fecha y no se incluyen en la ganancia.` : '',
    r.sinDetalle ? `${r.sinDetalle} de ${r.documentos} documentos no tienen su detalle disponible y no se incluyen.` : '',
  ].filter(Boolean);
  const comoCompletar = 'Registra tus compras o el costo de los productos en Inventario para completar el cálculo.';
  if (!r.productos.length) {
    return { text: `Todavía no puedo calcular la ganancia del ${tramo(rango)}: ninguna venta tiene un costo registrado a su fecha. ${comoCompletar}`, data: { advertencias: falta } };
  }
  const gastos = conGastos && await operacionDisponible() ? await resumirGastos(tenantId, rango) : null;
  const neta = gastos?.cantidad ? ganancia - gastos.base : null;
  const textoNeto = neta === null ? '' : `Después de ${usd.format(gastos!.base)} en gastos registrados quedan ${usd.format(neta)} de ganancia neta estimada${falta.length ? ', sin contar las ventas que no tienen costo' : ''}.`;
  return {
    text: [`Ganancia bruta estimada del ${tramo(rango)}: ${usd.format(ganancia)}, un ${porcentaje(ganancia, r.ventasConCosto)} de las ventas con costo conocido.`, textoNeto,
      falta.length ? `${falta.join(' ')} ${comoCompletar}` : ''].filter(Boolean).join('\n'),
    data: {
      ventasSinImpuestos: usd.format(r.ventas),
      ...(neta === null ? { ventasConCosto: usd.format(r.ventasConCosto) } : {}),
      costoVendido: usd.format(r.costo),
      gananciaBruta: usd.format(ganancia),
      margen: porcentaje(ganancia, r.ventasConCosto),
      ...(neta === null ? {} : { gastosDelMes: usd.format(gastos!.base), gananciaNeta: usd.format(neta) }),
      data: r.productos.slice(0, MAX_PRODUCTOS).map((p) => ({
        producto: p.producto, cantidad: p.cantidad, ventas: usd.format(p.ventas), costoVendido: usd.format(p.costo ?? 0),
        ganancia: usd.format(p.ventas - (p.costo ?? 0)), margen: porcentaje(p.ventas - (p.costo ?? 0), p.ventas),
      })),
      advertencias: [...falta, 'Valores sin IVA. Usa el costo de la última compra registrada hasta la fecha de cada venta.', neta !== null ? 'La ganancia neta resta solo los gastos registrados en Gastos, sin IVA. No incluye impuesto a la renta.'
        : gastos ? 'No hay gastos registrados en este período, así que no se calcula la ganancia neta.' : 'No descuenta sueldos, arriendo ni otros gastos.'],
    },
  };
}
