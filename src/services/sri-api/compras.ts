/**
 * Registro de facturas de proveedor en inventario (migración 026).
 *
 * Nada se aplica al importar o sincronizar: el usuario revisa cada factura y
 * decide si suma al stock o solo registra el costo.
 */
import { randomUUID } from 'crypto';
import { db } from './db';
import { CatalogoInvalido, CatalogoSinMigrar } from './catalogo-productos';
import { leerLineasXml, type LineaComprobante } from './comprobante-lineas';
import { resolveComprobanteXml } from './comprobante-xml-resolver';

const REINTENTO_MS = 60_000;
const DIAS_LISTADO = 90;
const MAX_LISTADO = 50;
const STOCK_MAX = 99_999_999.99;
const COSTO_MAX = 99_999_999;

let disponible = false;
let revisadoEn = 0;

export async function costosDisponibles(): Promise<boolean> {
  if (disponible) return true;
  if (Date.now() - revisadoEn < REINTENTO_MS) return false;
  const fila = await db.queryOne<{ tablas: string | number }>(
    `SELECT COUNT(*) AS tablas FROM information_schema.tables
     WHERE table_schema = ${process.env.DATABASE_URL ? 'current_schema()' : 'DATABASE()'}
       AND table_name IN ('compras_inventario', 'proveedor_productos', 'producto_costos', 'comprobante_lineas')`,
  );
  revisadoEn = Date.now();
  disponible = Number(fila?.tablas) === 4;
  return disponible;
}

export async function exigirCostos(): Promise<void> {
  if (!await costosDisponibles()) throw new CatalogoSinMigrar('026_compras_costos');
}

/** El cliente de una transacción es el del driver: cambia el marcador y la forma de la respuesta. */
async function ejecutar<T>(tx: { query: (sql: string, params: unknown[]) => Promise<unknown> }, sql: string, params: unknown[]): Promise<T[]> {
  if (process.env.DATABASE_URL) return (await tx.query(sql, params) as { rows: T[] }).rows;
  return (await tx.query(sql.replace(/\$\d+/g, '?'), params) as [T[]])[0];
}

const esDuplicado = (error: unknown) => /duplicate|unique/i.test(error instanceof Error ? error.message : String(error));
const redondear = (value: number, decimales: number) => Number(value.toFixed(decimales));

/** La clave de acceso empieza con la fecha de emisión (ddmmaaaa). */
export const fechaDeClave = (clave: string) => `${clave.slice(4, 8)}-${clave.slice(2, 4)}-${clave.slice(0, 2)}`;

const COMPRAS_RECIBIDAS = `c.tenant_id = $1 AND c.receptor_identificacion = $2 AND c.emisor_ruc <> $3
  AND c.tipo = '01' AND c.estado IN ('AUTORIZADO', 'PROCESADO')
  AND (c.ambiente IS NULL OR c.ambiente <> '1' OR NOT EXISTS (
    SELECT 1 FROM emisores e WHERE e.tenant_id = c.tenant_id AND e.ruc = c.receptor_identificacion AND e.ambiente = '2'))`;

type FilaCompra = { id: string; clave_acceso: string; serie: string | null; secuencial: string | null; emisor_ruc: string; emisor_razon_social: string | null; importe_total: string | number | null; registro_id: string | null; suma_stock: boolean | number | null };
const COLUMNAS_COMPRA = `c.id, c.clave_acceso, c.serie, c.secuencial, c.emisor_ruc, c.emisor_razon_social, c.importe_total, r.id AS registro_id, r.suma_stock`;
const JOIN_REGISTRO = 'LEFT JOIN compras_inventario r ON r.tenant_id = c.tenant_id AND r.clave_acceso = c.clave_acceso';

export type Compra = { claveAcceso: string; fecha: string; proveedor: string; numero: string; importe: number; registrada: boolean };

const compraDesdeFila = (fila: FilaCompra): Compra => ({
  claveAcceso: fila.clave_acceso,
  fecha: fechaDeClave(fila.clave_acceso),
  proveedor: fila.emisor_razon_social || fila.emisor_ruc,
  numero: [fila.serie, fila.secuencial].filter(Boolean).join('-'),
  importe: Number(fila.importe_total ?? 0),
  registrada: Boolean(fila.registro_id),
});

export async function listarCompras(tenantId: string, ruc: string, { registradas = false, termino = '' } = {}): Promise<Compra[]> {
  await exigirCostos();
  const desde = new Date(Date.now() - DIAS_LISTADO * 86_400_000).toISOString().slice(0, 10);
  const params: unknown[] = [tenantId, ruc, ruc, desde];
  let filtro = '';
  if (termino) {
    params.push(`%${termino.toLowerCase()}%`, `%${termino}%`);
    filtro = "AND (LOWER(COALESCE(c.emisor_razon_social, '')) LIKE $5 OR c.clave_acceso LIKE $6)";
  }
  const filas = await db.queryAll<FilaCompra>(
    `SELECT ${COLUMNAS_COMPRA} FROM comprobantes c ${JOIN_REGISTRO}
     WHERE ${COMPRAS_RECIBIDAS} AND c.fecha_emision >= $4 ${filtro}
       AND r.id IS ${registradas ? 'NOT NULL' : 'NULL'}
     ORDER BY c.fecha_emision DESC, c.clave_acceso DESC LIMIT ${MAX_LISTADO}`, params,
  );
  return filas.map(compraDesdeFila);
}

/** Pendientes de los últimos días, solo si la empresa ya registra compras: si no, sería un aviso permanente. */
export async function contarComprasPendientes(tenantId: string, ruc: string, desde: string): Promise<number> {
  if (!await costosDisponibles()) return 0;
  if (!await db.queryOne('SELECT id FROM compras_inventario WHERE tenant_id = $1 LIMIT 1', [tenantId])) return 0;
  const fila = await db.queryOne<{ total: string | number }>(
    `SELECT COUNT(*) AS total FROM comprobantes c ${JOIN_REGISTRO} WHERE ${COMPRAS_RECIBIDAS} AND c.fecha_emision >= $4 AND r.id IS NULL`,
    [tenantId, ruc, ruc, desde],
  );
  return Number(fila?.total ?? 0);
}

/** Sin código, la descripción identifica la línea del proveedor. */
const codigoProveedor = ({ codigo, descripcion }: LineaComprobante) => (codigo || `~${descripcion}`).slice(0, 100);

async function cargarCompra(tenantId: string, ruc: string, claveAcceso: string) {
  await exigirCostos();
  if (!/^\d{49}$/.test(claveAcceso)) throw new CatalogoInvalido('La clave de acceso debe tener 49 dígitos.');
  const fila = await db.queryOne<FilaCompra>(
    `SELECT ${COLUMNAS_COMPRA} FROM comprobantes c ${JOIN_REGISTRO} WHERE ${COMPRAS_RECIBIDAS} AND c.clave_acceso = $4`,
    [tenantId, ruc, ruc, claveAcceso],
  );
  if (!fila) throw new CatalogoInvalido('No encontramos esa factura de compra autorizada en la empresa activa.', 404);
  return fila;
}

async function lineasDeCompra(fila: FilaCompra) {
  const xml = await resolveComprobanteXml(fila.clave_acceso, { comprobanteId: fila.id });
  const lineas = xml ? await leerLineasXml(xml).catch(() => []) : [];
  if (!lineas.length) throw new CatalogoInvalido('No pudimos leer el detalle de esta factura. Importa su XML desde Documentos o inténtalo más tarde.', 409);
  return lineas;
}

export type LineaCompra = {
  linea: number; codigo: string; descripcion: string; cantidad: number; costoTotal: number; ivaPorcentaje: number;
  sugerencia: { productoId: string | null; unidades: number; origen: 'historial' | 'codigo_barras' } | null;
};

export async function detalleCompra(tenantId: string, ruc: string, claveAcceso: string) {
  const fila = await cargarCompra(tenantId, ruc, claveAcceso);
  const lineas = await lineasDeCompra(fila);
  const [historial, barras] = await Promise.all([
    db.queryAll<{ codigo_proveedor: string; producto_id: string | null; factor: string | number }>(
      `SELECT m.codigo_proveedor, m.producto_id, m.factor FROM proveedor_productos m
       LEFT JOIN productos p ON p.id = m.producto_id AND p.tenant_id = m.tenant_id
       WHERE m.tenant_id = $1 AND m.proveedor_ruc = $2 AND (m.producto_id IS NULL OR p.activo = true)`, [tenantId, fila.emisor_ruc],
    ),
    db.queryAll<{ id: string; codigo_barras: string }>(
      "SELECT id, codigo_barras FROM productos WHERE tenant_id = $1 AND activo = true AND tipo <> 'servicio' AND codigo_barras IS NOT NULL", [tenantId],
    ),
  ]);
  const conocidos = new Map(historial.map((h) => [h.codigo_proveedor, h]));
  const porBarras = new Map(barras.map((b) => [b.codigo_barras, b.id]));
  return {
    compra: compraDesdeFila(fila),
    sumaStock: fila.registro_id ? Boolean(fila.suma_stock) : null,
    lineas: lineas.map((linea): LineaCompra => {
      const conocido = conocidos.get(codigoProveedor(linea));
      // Un código corto del proveedor puede coincidir con uno propio sin ser el mismo producto: solo se sugieren códigos de barras.
      const barra = [linea.codigo, linea.codigoAuxiliar].filter((c) => /^\d{8,14}$/.test(c)).map((c) => porBarras.get(c)).find(Boolean);
      return {
        linea: linea.linea, codigo: linea.codigo, descripcion: linea.descripcion, cantidad: linea.cantidad,
        costoTotal: redondear(linea.neto + linea.otrosImpuestos, 6), ivaPorcentaje: linea.ivaPorcentaje,
        sugerencia: conocido ? { productoId: conocido.producto_id, unidades: redondear(linea.cantidad * Number(conocido.factor), 2), origen: 'historial' }
          : barra ? { productoId: barra, unidades: redondear(linea.cantidad, 2), origen: 'codigo_barras' } : null,
      };
    }),
  };
}

type Entrada = { linea: number; productoId: string | null; unidades: number };

function leerEntradas(value: unknown, lineas: LineaComprobante[]): Map<number, Entrada> {
  const entradas = new Map<number, Entrada>();
  for (const item of Array.isArray(value) ? value as Partial<Entrada>[] : []) {
    if (typeof item?.linea !== 'number' || entradas.has(item.linea)) throw new CatalogoInvalido('Las líneas de la compra no son válidas.');
    const productoId = typeof item.productoId === 'string' && item.productoId ? item.productoId : null;
    const unidades = productoId ? Number(item.unidades) : 0;
    if (productoId && (!Number.isFinite(unidades) || unidades < 0.01 || unidades > STOCK_MAX || Math.abs(redondear(unidades, 2) - unidades) > 1e-9)) {
      throw new CatalogoInvalido(`Indica las unidades de la línea ${item.linea}: mayores a 0 y con hasta 2 decimales.`);
    }
    entradas.set(item.linea, { linea: item.linea, productoId, unidades });
  }
  if (entradas.size !== lineas.length || lineas.some(({ linea }) => !entradas.has(linea))) {
    throw new CatalogoInvalido('Asigna un producto a cada línea o márcala como «No es inventario».');
  }
  return entradas;
}

/** Los importes salen siempre del XML; del cliente solo se aceptan el producto y las unidades. */
export async function registrarCompra(tenantId: string, ruc: string, usuarioId: string, body: Record<string, unknown>) {
  if (typeof body.sumarStock !== 'boolean') throw new CatalogoInvalido('Elige si la compra suma al stock o solo registra el costo.');
  const sumarStock = body.sumarStock;
  const fila = await cargarCompra(tenantId, ruc, String(body.claveAcceso ?? ''));
  const yaRegistrada = () => new CatalogoInvalido('Esta compra ya está registrada en el inventario.', 409);
  if (fila.registro_id) throw yaRegistrada();
  const lineas = await lineasDeCompra(fila);
  const entradas = leerEntradas(body.lineas, lineas);

  // Un producto puede venir en varias líneas (por ejemplo, unidades de regalo a $0): su costo es el total entre todas.
  const productos = new Map<string, { unidades: number; costo: number }>();
  for (const linea of lineas) {
    const { productoId, unidades } = entradas.get(linea.linea)!;
    if (!productoId) continue;
    const previo = productos.get(productoId) ?? { unidades: 0, costo: 0 };
    productos.set(productoId, { unidades: previo.unidades + unidades, costo: previo.costo + linea.neto + linea.otrosImpuestos });
  }

  const ahora = new Date();
  const fecha = fechaDeClave(fila.clave_acceso);
  await db.transaction(async (tx) => {
    try {
      // La clave única se reclama primero: un segundo envío falla antes de tocar el stock.
      await ejecutar(tx, 'INSERT INTO compras_inventario (id, tenant_id, clave_acceso, suma_stock, usuario_id, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [randomUUID(), tenantId, fila.clave_acceso, sumarStock, usuarioId, ahora]);
    } catch (error) {
      throw esDuplicado(error) ? yaRegistrada() : error;
    }

    // Orden fijo para que dos compras simultáneas no se bloqueen entre sí.
    for (const [productoId, { unidades, costo }] of [...productos].sort(([a], [b]) => a.localeCompare(b))) {
      const [producto] = await ejecutar<{ nombre: string; stock: string | number; tipo: string }>(tx,
        'SELECT nombre, stock, tipo FROM productos WHERE tenant_id = $1 AND id = $2 AND activo = true FOR UPDATE', [tenantId, productoId]);
      if (!producto) throw new CatalogoInvalido('Uno de los productos elegidos ya no está activo en esta empresa.');
      if (producto.tipo === 'servicio') throw new CatalogoInvalido(`«${producto.nombre}» es un servicio y no maneja inventario.`);
      if (costo > 0) {
        await ejecutar(tx, `INSERT INTO producto_costos (id, tenant_id, producto_id, fecha, costo_unitario, origen, clave_acceso, created_at)
          VALUES ($1,$2,$3,$4,$5,'COMPRA',$6,$7)`, [randomUUID(), tenantId, productoId, fecha, redondear(costo / unidades, 6), fila.clave_acceso, ahora]);
      }
      if (!sumarStock) continue;
      const antes = Number(producto.stock);
      const cantidad = redondear(unidades, 2);
      const despues = redondear(antes + cantidad, 2);
      if (despues > STOCK_MAX) throw new CatalogoInvalido(`El stock de «${producto.nombre}» superaría el máximo permitido.`);
      await ejecutar(tx, `INSERT INTO inventario_movimientos
          (id, tenant_id, producto_id, tipo, cantidad, stock_antes, stock_despues, motivo, referencia, created_at)
        VALUES ($1,$2,$3,'ENTRADA',$4,$5,$6,$7,$8,$9)`,
        [randomUUID(), tenantId, productoId, cantidad, antes, despues, `Compra a ${fila.emisor_razon_social || fila.emisor_ruc}`.slice(0, 255), fila.clave_acceso, ahora]);
      await ejecutar(tx, 'UPDATE productos SET stock = $1, updated_at = $2 WHERE tenant_id = $3 AND id = $4', [despues, ahora, tenantId, productoId]);
    }

    const equivalencias = new Map(lineas.map((linea) => [codigoProveedor(linea), { ...entradas.get(linea.linea)!, cantidad: linea.cantidad }]));
    for (const [codigo, { productoId, unidades, cantidad }] of equivalencias) {
      await ejecutar(tx, 'DELETE FROM proveedor_productos WHERE tenant_id = $1 AND proveedor_ruc = $2 AND codigo_proveedor = $3', [tenantId, fila.emisor_ruc, codigo]);
      await ejecutar(tx, `INSERT INTO proveedor_productos (id, tenant_id, proveedor_ruc, codigo_proveedor, producto_id, factor, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [randomUUID(), tenantId, fila.emisor_ruc, codigo, productoId, productoId && cantidad > 0 ? redondear(unidades / cantidad, 6) : 1, ahora]);
    }
  });
  return { productos: productos.size, omitidas: [...entradas.values()].filter(({ productoId }) => !productoId).length, sumaStock: sumarStock };
}

export type CostoProducto = { fecha: string; costoUnitario: number; origen: string };

async function exigirProducto(tenantId: string, productoId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(productoId) || !await db.queryOne('SELECT id FROM productos WHERE tenant_id = $1 AND id = $2', [tenantId, productoId])) {
    throw new CatalogoInvalido('Producto no encontrado.', 404);
  }
}

export async function listarCostos(tenantId: string, productoId: string): Promise<CostoProducto[]> {
  await exigirCostos();
  await exigirProducto(tenantId, productoId);
  const filas = await db.queryAll<{ fecha: string | Date; costo_unitario: string | number; origen: string }>(
    `SELECT ${process.env.DATABASE_URL ? "TO_CHAR(fecha, 'YYYY-MM-DD')" : "DATE_FORMAT(fecha, '%Y-%m-%d')"} AS fecha, costo_unitario, origen
     FROM producto_costos WHERE tenant_id = $1 AND producto_id = $2 ORDER BY producto_costos.fecha DESC, created_at DESC LIMIT 10`, [tenantId, productoId],
  );
  return filas.map((f) => ({ fecha: String(f.fecha), costoUnitario: Number(f.costo_unitario), origen: f.origen }));
}

export async function registrarCosto(tenantId: string, body: Record<string, unknown>, hoy: string): Promise<void> {
  await exigirCostos();
  const productoId = String(body.productoId ?? '');
  const costo = typeof body.costoUnitario === 'number' ? body.costoUnitario : NaN;
  const desde = String(body.desde ?? hoy);
  if (!(costo >= 0 && costo <= COSTO_MAX)) throw new CatalogoInvalido('El costo debe ser un número mayor o igual a 0.');
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(desde) ? new Date(`${desde}T00:00:00Z`) : null;
  if (!fecha || Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== desde || desde > hoy) throw new CatalogoInvalido('La fecha del costo no es válida o es futura.');
  await exigirProducto(tenantId, productoId);
  await db.query(
    `INSERT INTO producto_costos (id, tenant_id, producto_id, fecha, costo_unitario, origen, created_at) VALUES ($1,$2,$3,$4,$5,'MANUAL',$6)`,
    [randomUUID(), tenantId, productoId, desde, redondear(costo, 6), new Date()],
  );
}
