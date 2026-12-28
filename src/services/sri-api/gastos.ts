/**
 * Gastos del negocio (migración 027). La mercadería para vender no es un gasto: su costo
 * se resta al vender. Por eso una factura cuenta como inventario o como gasto, nunca como ambos.
 */
import { randomUUID } from 'crypto';
import { CATEGORIAS_GASTO, PAGADO_CON, nombreCategoria, type CategoriaGasto, type PagadoCon } from '@/lib/gastos';
import { AssistantError } from './assistant-access';
import { hoyEcuador, rangoMes, tramo, type Range } from './assistant-insights';
import { devolverGasto, retirarParaGasto } from './caja';
import { CatalogoInvalido } from './catalogo-productos';
import { COMPRAS_RECIBIDAS, exigirCostos, fechaDeClave } from './compras';
import { claveFoto, claveFotoSql, estadoDocumento, normalizarNumero } from './documento-foto';
import { db } from './db';
import { esUuid, exigirOperacion, exigirTexto, leerFecha, leerMonto, leerTexto } from './operacion-diaria';
import { ejecutar, esDuplicado, fechaIso, redondear } from './sql-tx';

const MAX_LISTADO = 200;
const MAX_FACTURAS = 50;
const DIAS_FACTURAS = 90;
const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });

export type Gasto = {
  id: string; fecha: string; categoria: string; descripcion: string; proveedor: string | null; documento: string | null;
  base: number; iva: number; total: number; pagadoCon: string; conFactura: boolean;
};
export type ResumenGastos = { base: number; iva: number; total: number; cantidad: number; categorias: { categoria: string; base: number }[] };
export type FacturaGasto = { claveAcceso: string; fecha: string; proveedor: string; numero: string; total: number; iva: number | null };

export function leerMes(value: unknown, hoy = hoyEcuador()): string {
  if (value === null || value === undefined || value === '') return hoy.slice(0, 7);
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new CatalogoInvalido('Indica el mes como AAAA-MM.');
  return value;
}

export async function resumirGastos(tenantId: string, { desde, hasta }: Range): Promise<ResumenGastos> {
  await exigirOperacion();
  const filas = await db.queryAll<{ categoria: string; cantidad: string | number; base: string | number; iva: string | number; total: string | number }>(
    `SELECT categoria, COUNT(*) AS cantidad, SUM(base) AS base, SUM(iva) AS iva, SUM(total) AS total FROM gastos
     WHERE tenant_id = $1 AND anulado_en IS NULL AND fecha >= $2 AND fecha <= $3 GROUP BY categoria`, [tenantId, desde, hasta],
  );
  const sumar = (campo: 'base' | 'iva' | 'total' | 'cantidad') => redondear(filas.reduce((total, f) => total + Number(f[campo]), 0), 2);
  return {
    base: sumar('base'), iva: sumar('iva'), total: sumar('total'), cantidad: sumar('cantidad'),
    categorias: filas.map((f) => ({ categoria: f.categoria, base: Number(f.base) })).sort((a, b) => b.base - a.base),
  };
}

export async function listarGastos(tenantId: string, mes: string): Promise<{ gastos: Gasto[]; resumen: ResumenGastos }> {
  await exigirOperacion();
  const rango = rangoMes(mes);
  const [filas, resumen] = await Promise.all([
    db.queryAll<Record<string, string | number | null>>(
      `SELECT id, ${fechaIso('fecha')} AS dia, categoria, descripcion, proveedor, documento, clave_acceso, base, iva, total, pagado_con FROM gastos
       WHERE tenant_id = $1 AND anulado_en IS NULL AND fecha >= $2 AND fecha <= $3
       ORDER BY gastos.fecha DESC, created_at DESC LIMIT ${MAX_LISTADO}`, [tenantId, rango.desde, rango.hasta],
    ),
    resumirGastos(tenantId, rango),
  ]);
  return {
    resumen,
    gastos: filas.map((f) => ({
      id: String(f.id), fecha: String(f.dia), categoria: String(f.categoria), descripcion: String(f.descripcion),
      proveedor: f.proveedor as string | null, documento: f.documento as string | null,
      base: Number(f.base), iva: Number(f.iva), total: Number(f.total), pagadoCon: String(f.pagado_con), conFactura: Boolean(f.clave_acceso),
    })),
  };
}

type FilaFactura = { clave_acceso: string; serie: string | null; secuencial: string | null; emisor_ruc: string; emisor_razon_social: string | null; importe_total: string | number | null; total_iva: string | number | null; total_sin_impuesto: string | number | null };
/** La factura por su clave de acceso o por la que tuvo al ingresarla por foto. */
const MISMA = `IN (c.clave_acceso, ${claveFotoSql('c.clave_acceso')})`;
/** Quedan fuera las que ya son gasto y las que ya dieron costo a un producto. */
const FACTURAS_LIBRES = `SELECT c.clave_acceso, c.serie, c.secuencial, c.emisor_ruc, c.emisor_razon_social, c.importe_total, c.total_iva, c.total_sin_impuesto
  FROM comprobantes c WHERE ${COMPRAS_RECIBIDAS} AND c.importe_total > 0
    AND NOT EXISTS (SELECT 1 FROM gastos g WHERE g.tenant_id = c.tenant_id AND g.clave_acceso ${MISMA})
    AND NOT EXISTS (SELECT 1 FROM producto_costos k WHERE k.tenant_id = c.tenant_id AND k.clave_acceso ${MISMA})
    AND NOT EXISTS (SELECT 1 FROM compras_inventario r WHERE r.tenant_id = c.tenant_id AND r.clave_acceso ${MISMA} AND r.suma_stock = true)`;

function facturaDesdeFila(f: FilaFactura): FacturaGasto {
  const total = Number(f.importe_total);
  const sinImpuesto = Number(f.total_sin_impuesto ?? 0);
  const iva = f.total_iva !== null ? Number(f.total_iva) : sinImpuesto > 0 ? redondear(total - sinImpuesto, 2) : null;
  return {
    claveAcceso: f.clave_acceso, fecha: fechaDeClave(f.clave_acceso), proveedor: f.emisor_razon_social || f.emisor_ruc,
    numero: [f.serie, f.secuencial].filter(Boolean).join('-'), total, iva: iva !== null && iva >= 0 && iva <= total ? iva : null,
  };
}

export async function facturasParaGasto(tenantId: string, ruc: string): Promise<FacturaGasto[]> {
  await Promise.all([exigirOperacion(), exigirCostos()]);
  const desde = new Date(Date.now() - DIAS_FACTURAS * 86_400_000).toISOString().slice(0, 10);
  const filas = await db.queryAll<FilaFactura>(
    `${FACTURAS_LIBRES} AND c.fecha_emision >= $4 ORDER BY c.fecha_emision DESC, c.clave_acceso DESC LIMIT ${MAX_FACTURAS}`, [tenantId, ruc, ruc, desde],
  );
  return filas.map(facturaDesdeFila);
}

async function buscarFactura(tenantId: string, ruc: () => Promise<string>, claveAcceso: unknown): Promise<FacturaGasto> {
  if (typeof claveAcceso !== 'string' || !/^\d{49}$/.test(claveAcceso)) throw new CatalogoInvalido('La clave de acceso debe tener 49 dígitos.');
  await exigirCostos();
  const propio = await ruc();
  const fila = await db.queryOne<FilaFactura>(`${FACTURAS_LIBRES} AND c.clave_acceso = $4`, [tenantId, propio, propio, claveAcceso]);
  if (!fila) throw new CatalogoInvalido('Esa factura no está disponible: ya es un gasto, ya se registró en inventario o no pertenece a la empresa.', 409);
  return facturaDesdeFila(fila);
}

/** Con factura, el total, la fecha y el proveedor salen del comprobante. El IVA se puede corregir. */
export async function registrarGasto(tenantId: string, usuarioId: string, body: Record<string, unknown>, ruc: () => Promise<string>, hoy = hoyEcuador()): Promise<{ id: string; total: number }> {
  await exigirOperacion();
  const categoria = CATEGORIAS_GASTO.find(({ codigo }) => codigo === body.categoria)?.codigo as CategoriaGasto | undefined;
  if (!categoria) throw new CatalogoInvalido('Elige una categoría.');
  const pagadoCon = PAGADO_CON.find(({ codigo }) => codigo === body.pagadoCon)?.codigo as PagadoCon | undefined;
  if (!pagadoCon) throw new CatalogoInvalido('Elige cómo se pagó.');
  const descripcion = exigirTexto(body.descripcion, 255, 'Escribe en qué se gastó.');
  const factura = body.claveAcceso ? await buscarFactura(tenantId, ruc, body.claveAcceso) : null;
  const total = factura?.total ?? leerMonto(body.total, 'El total');
  const iva = leerMonto(body.iva ?? 0, 'El IVA', { cero: true });
  if (iva >= total) throw new CatalogoInvalido('El IVA debe ser menor que el total.');
  const fecha = factura?.fecha ?? leerFecha(body.fecha ?? hoy, 'La fecha');
  if (fecha > hoy) throw new CatalogoInvalido('La fecha no puede ser futura.');

  // Con RUC y número se reconoce la factura aunque después llegue su XML.
  const numero = !factura && body.rucProveedor ? normalizarNumero(body.documento) : null;
  if (numero && !/^\d{13}$/.test(String(body.rucProveedor))) throw new CatalogoInvalido('El RUC del proveedor debe tener 13 dígitos.');
  const clave = factura?.claveAcceso ?? (numero ? claveFoto(String(body.rucProveedor), numero) : null);
  if (numero && clave) {
    await exigirCostos();
    const { facturaSistema, yaRegistrada } = await estadoDocumento(tenantId, await ruc().catch(() => null), clave);
    if (facturaSistema) throw new CatalogoInvalido('Esa factura ya está en Documentos. Elígela en «Factura recibida».', 409);
    if (yaRegistrada) throw new CatalogoInvalido('Esa factura ya está registrada en inventario o como gasto.', 409);
  }

  const id = randomUUID();
  const ahora = new Date();
  try {
    await db.transaction(async (tx) => {
      if (clave) {
        const [registro] = await ejecutar(tx, 'SELECT id FROM compras_inventario WHERE tenant_id = $1 AND clave_acceso = $2 FOR UPDATE', [tenantId, clave]);
        // Sale de las compras pendientes de inventario; su clave única también impide registrarla allí a la vez.
        if (!registro) {
          await ejecutar(tx, 'INSERT INTO compras_inventario (id, tenant_id, clave_acceso, suma_stock, usuario_id, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
            [randomUUID(), tenantId, clave, false, usuarioId, ahora]);
        }
      }
      const movimiento = pagadoCon === 'CAJA' ? await retirarParaGasto(tx, tenantId, usuarioId, total, descripcion) : null;
      await ejecutar(tx, `INSERT INTO gastos (id, tenant_id, fecha, categoria, descripcion, proveedor, documento, clave_acceso, base, iva, total, pagado_con, caja_movimiento_id, usuario_id, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [id, tenantId, fecha, categoria, descripcion, factura?.proveedor.slice(0, 255) ?? leerTexto(body.proveedor, 255), factura?.numero.slice(0, 30) ?? numero ?? leerTexto(body.documento, 30),
          clave, redondear(total - iva, 2), iva, total, pagadoCon, movimiento, usuarioId, ahora]);
    });
  } catch (error) {
    throw esDuplicado(error) ? new CatalogoInvalido('Esa factura acaba de registrarse en inventario o como gasto.', 409) : error;
  }
  return { id, total };
}

export async function anularGasto(tenantId: string, id: string): Promise<void> {
  await exigirOperacion();
  if (!esUuid(id)) throw new CatalogoInvalido('Gasto no encontrado.', 404);
  await db.transaction(async (tx) => {
    const [gasto] = await ejecutar<{ clave_acceso: string | null; caja_movimiento_id: string | null }>(tx,
      'SELECT clave_acceso, caja_movimiento_id FROM gastos WHERE tenant_id = $1 AND id = $2 AND anulado_en IS NULL FOR UPDATE', [tenantId, id]);
    if (!gasto) throw new CatalogoInvalido('Gasto no encontrado o ya anulado.', 404);
    await ejecutar(tx, 'UPDATE gastos SET anulado_en = $1, clave_acceso = NULL, caja_movimiento_id = NULL WHERE id = $2', [new Date(), id]);
    if (gasto.caja_movimiento_id) await devolverGasto(tx, tenantId, gasto.caja_movimiento_id);
    // La factura vuelve a quedar disponible para inventario o para otro gasto.
    if (gasto.clave_acceso) await ejecutar(tx, 'DELETE FROM compras_inventario WHERE tenant_id = $1 AND clave_acceso = $2 AND suma_stock = false', [tenantId, gasto.clave_acceso]);
  });
}

export async function consultarGastos(tenantId: string, { periodo }: { periodo?: string }, hoy = hoyEcuador()) {
  const mes = periodo ?? hoy.slice(0, 7);
  if (mes > hoy.slice(0, 7)) throw new AssistantError(422, 'Elige un mes que ya haya empezado.');
  const rango = rangoMes(mes, mes === hoy.slice(0, 7) ? Number(hoy.slice(8)) : 31);
  const r = await resumirGastos(tenantId, rango);
  if (!r.cantidad) return { text: `No hay gastos registrados del ${tramo(rango)}.`, data: { data: [] } };
  return {
    text: `Gastos registrados del ${tramo(rango)}: ${usd.format(r.total)} con IVA.`,
    data: {
      registrados: r.cantidad, gastosSinIva: usd.format(r.base), ivaDeGastos: usd.format(r.iva), totalGastado: usd.format(r.total),
      data: r.categorias.map(({ categoria, base }) => ({ categoria: nombreCategoria(categoria), gastosSinIva: usd.format(base) })),
      advertencias: ['Solo incluye los gastos registrados en Gastos. La nómina y las cuentas por pagar no se suman solas.'],
    },
  };
}
