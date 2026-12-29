/**
 * Registro de facturas de proveedor en inventario (migración 026).
 *
 * Nada se aplica al importar o sincronizar: el usuario revisa cada factura y
 * decide si suma al stock o solo registra el costo.
 */
import { randomUUID } from 'crypto';
import { db } from './db';
import { CatalogoInvalido, CatalogoSinMigrar } from './catalogo-productos';
import { claveFoto, claveFotoSql, esClaveFoto, estadoDocumento, normalizarNumero } from './documento-foto';
import { crearCuentaDeCompra, ensureCuentasTables, type DeudaCompra } from './cuentas';
import { leerLineasXml, type LineaComprobante } from './comprobante-lineas';
import { resolveComprobanteXml } from './comprobante-xml-resolver';
import { toleranciaLineas } from '@/lib/tolerancia-lineas';
import { exigirTexto, leerFecha, leerMonto, leerTexto } from './operacion-diaria';
import { ejecutar, esDuplicado, fechaIso, redondear, type Tx } from './sql-tx';

const REINTENTO_MS = 60_000;
const DIAS_LISTADO = 90;
const MAX_LISTADO = 50;
const STOCK_MAX = 99_999_999.99;
const COSTO_MAX = 99_999_999;
const MAX_LINEAS_FOTO = 100;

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

/** La clave de acceso empieza con la fecha de emisión (ddmmaaaa). */
export const fechaDeClave = (clave: string) => `${clave.slice(4, 8)}-${clave.slice(2, 4)}-${clave.slice(0, 2)}`;

/** Y lleva el establecimiento, el punto de emisión y el secuencial: 001-001-000000123. */
const numeroDeClave = (clave: string) => `${clave.slice(24, 27)}-${clave.slice(27, 30)}-${clave.slice(30, 39)}`;

/** Facturas de proveedor autorizadas. Parámetros $1 a $3: empresa, RUC y RUC. */
export const COMPRAS_RECIBIDAS = `c.tenant_id = $1 AND c.receptor_identificacion = $2 AND c.emisor_ruc <> $3
  AND c.tipo = '01' AND c.estado IN ('AUTORIZADO', 'PROCESADO')
  AND (c.ambiente IS NULL OR c.ambiente <> '1' OR NOT EXISTS (
    SELECT 1 FROM emisores e WHERE e.tenant_id = c.tenant_id AND e.ruc = c.receptor_identificacion AND e.ambiente = '2'))`;

type FilaCompra = { id: string; clave_acceso: string; serie: string | null; secuencial: string | null; emisor_ruc: string; emisor_razon_social: string | null; importe_total: string | number | null; registro_id: string | null; suma_stock: boolean | number | null };
const COLUMNAS_COMPRA = `c.id, c.clave_acceso, c.serie, c.secuencial, c.emisor_ruc, c.emisor_razon_social, c.importe_total, r.id AS registro_id, r.suma_stock`;
/** También cuenta como registrada si antes se ingresó por foto. */
const JOIN_REGISTRO = `LEFT JOIN compras_inventario r ON r.tenant_id = c.tenant_id AND r.clave_acceso IN (c.clave_acceso, ${claveFotoSql('c.clave_acceso')})`;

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
  const compras = filas.map(compraDesdeFila);
  if (!registradas || !await fotoDisponible()) return compras;
  // Las que llegaron después por XML ya están en la lista anterior.
  const fotos = await db.queryAll<FilaFoto>(
    `SELECT ${COLUMNAS_FOTO} FROM compras_foto f WHERE f.tenant_id = $1 AND f.fecha >= $2
       AND NOT EXISTS (SELECT 1 FROM comprobantes c WHERE ${COMPRAS_RECIBIDAS.replace(/\$(\d)/g, (_, n: string) => `$${Number(n) + 2}`)} AND ${claveFotoSql('c.clave_acceso')} = f.clave)
       ${termino ? "AND (LOWER(f.proveedor_nombre) LIKE $6 OR f.clave LIKE $7)" : ''}
     ORDER BY f.fecha DESC LIMIT ${MAX_LISTADO}`, [tenantId, desde, tenantId, ruc, ruc, ...(termino ? [`%${termino.toLowerCase()}%`, `%${termino}%`] : [])],
  );
  return [...compras, ...fotos.map(compraDesdeFoto)].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, MAX_LISTADO);
}

type FilaFoto = { clave: string; proveedor_nombre: string; numero: string; dia: string; total: string | number; lineas: string };
const COLUMNAS_FOTO = `f.clave, f.proveedor_nombre, f.numero, ${fechaIso('f.fecha')} AS dia, f.total, f.lineas`;
const compraDesdeFoto = (f: FilaFoto): Compra => ({ claveAcceso: f.clave, fecha: f.dia, proveedor: f.proveedor_nombre, numero: f.numero, importe: Number(f.total), registrada: true });

let conFoto = false;
let fotoRevisadaEn = 0;
/** Tabla compras_foto (migración 028). */
export async function fotoDisponible(): Promise<boolean> {
  if (conFoto) return true;
  if (Date.now() - fotoRevisadaEn < REINTENTO_MS) return false;
  const fila = await db.queryOne<{ tablas: string | number }>(
    `SELECT COUNT(*) AS tablas FROM information_schema.tables
     WHERE table_schema = ${process.env.DATABASE_URL ? 'current_schema()' : 'DATABASE()'} AND table_name = 'compras_foto'`,
  );
  fotoRevisadaEn = Date.now();
  conFoto = Number(fila?.tablas) === 1;
  return conFoto;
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
const codigoProveedor = ({ codigo, descripcion }: { codigo: string; descripcion: string }) => (codigo || `~${descripcion}`).slice(0, 100);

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

type LineaProveedor = { codigo: string; codigoAuxiliar?: string; descripcion: string; cantidad: number };

async function sugerencias(tenantId: string, proveedorRuc: string): Promise<(linea: LineaProveedor) => LineaCompra['sugerencia']> {
  const [historial, barras] = await Promise.all([
    db.queryAll<{ codigo_proveedor: string; producto_id: string | null; factor: string | number }>(
      `SELECT m.codigo_proveedor, m.producto_id, m.factor FROM proveedor_productos m
       LEFT JOIN productos p ON p.id = m.producto_id AND p.tenant_id = m.tenant_id
       WHERE m.tenant_id = $1 AND m.proveedor_ruc = $2 AND (m.producto_id IS NULL OR p.activo = true)`, [tenantId, proveedorRuc],
    ),
    db.queryAll<{ id: string; codigo_barras: string }>(
      "SELECT id, codigo_barras FROM productos WHERE tenant_id = $1 AND activo = true AND tipo <> 'servicio' AND codigo_barras IS NOT NULL", [tenantId],
    ),
  ]);
  const conocidos = new Map(historial.map((h) => [h.codigo_proveedor, h]));
  const porBarras = new Map(barras.map((b) => [b.codigo_barras, b.id]));
  return (linea) => {
    const conocido = conocidos.get(codigoProveedor(linea));
    if (conocido) return { productoId: conocido.producto_id, unidades: redondear(linea.cantidad * Number(conocido.factor), 2), origen: 'historial' };
    // Un código corto del proveedor puede coincidir con uno propio sin ser el mismo producto: solo se sugieren códigos de barras.
    const barra = [linea.codigo, linea.codigoAuxiliar ?? ''].filter((c) => /^\d{8,14}$/.test(c)).map((c) => porBarras.get(c)).find(Boolean);
    return barra ? { productoId: barra, unidades: redondear(linea.cantidad, 2), origen: 'codigo_barras' } : null;
  };
}

export async function detalleCompra(tenantId: string, ruc: string, claveAcceso: string) {
  if (esClaveFoto(claveAcceso)) return detalleCompraFoto(tenantId, claveAcceso);
  const fila = await cargarCompra(tenantId, ruc, claveAcceso);
  const lineas = await lineasDeCompra(fila);
  const sugerir = await sugerencias(tenantId, fila.emisor_ruc);
  return {
    compra: compraDesdeFila(fila),
    sumaStock: fila.registro_id ? Boolean(fila.suma_stock) : null,
    lineas: lineas.map((linea): LineaCompra => ({
      linea: linea.linea, codigo: linea.codigo, descripcion: linea.descripcion, cantidad: linea.cantidad,
      costoTotal: redondear(linea.neto + linea.otrosImpuestos, 6), ivaPorcentaje: linea.ivaPorcentaje, sugerencia: sugerir(linea),
    })),
  };
}

async function detalleCompraFoto(tenantId: string, clave: string) {
  const fila = await fotoDisponible() ? await db.queryOne<FilaFoto & { suma_stock: boolean | number }>(
    `SELECT ${COLUMNAS_FOTO}, r.suma_stock FROM compras_foto f JOIN compras_inventario r ON r.tenant_id = f.tenant_id AND r.clave_acceso = f.clave
     WHERE f.tenant_id = $1 AND f.clave = $2`, [tenantId, clave]) : null;
  if (!fila) throw new CatalogoInvalido('Compra no encontrada.', 404);
  const lineas = JSON.parse(fila.lineas) as { codigo: string; descripcion: string; cantidad: number; costoTotal: number }[];
  return {
    compra: compraDesdeFoto(fila), sumaStock: Boolean(fila.suma_stock),
    lineas: lineas.map((l, i): LineaCompra => ({ ...l, linea: i + 1, ivaPorcentaje: 0, sugerencia: null })),
  };
}

/** Sugerencias para las líneas leídas de una foto, antes de registrarlas. */
export async function sugerirLineas(tenantId: string, proveedorRuc: string, lineas: LineaProveedor[]) {
  const sugerir = await sugerencias(tenantId, proveedorRuc);
  return lineas.map(sugerir);
}

const yaRegistrada = () => new CatalogoInvalido('Esta compra ya está registrada en inventario o como gasto.', 409);

type Entrada = { linea: number; productoId: string | null; unidades: number };

function leerEntradas(value: unknown, lineas: { linea: number }[]): Map<number, Entrada> {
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

export const esCredito = (body: Record<string, unknown>) => body.pago === 'CREDITO';

/** Deuda de una compra a crédito, por el total de la factura con impuestos. `null` si ya está pagada o no se indicó. */
function leerDeuda(body: Record<string, unknown>, factura: Omit<DeudaCompra, 'vence'>): DeudaCompra | null {
  if (body.pago !== undefined && body.pago !== 'PAGADA' && !esCredito(body)) throw new CatalogoInvalido('Indica si la factura ya está pagada o es a crédito.');
  if (!esCredito(body)) return null;
  const vence = leerFecha(body.vence, 'La fecha de pago');
  if (vence < factura.fecha) throw new CatalogoInvalido('La fecha de pago no puede ser anterior a la factura.');
  if (!(factura.total > 0)) throw new CatalogoInvalido('Esta factura no tiene un total válido para crear la cuenta por pagar.');
  return { ...factura, vence };
}

/** Los importes salen siempre del XML; del cliente solo se aceptan el producto y las unidades. */
export async function registrarCompra(tenantId: string, ruc: string, usuarioId: string, body: Record<string, unknown>) {
  if (typeof body.sumarStock !== 'boolean') throw new CatalogoInvalido('Elige si la compra suma al stock o solo registra el costo.');
  const sumarStock = body.sumarStock;
  const fila = await cargarCompra(tenantId, ruc, String(body.claveAcceso ?? ''));
  if (fila.registro_id) throw yaRegistrada();
  const fecha = fechaDeClave(fila.clave_acceso), proveedor = fila.emisor_razon_social || fila.emisor_ruc;
  const deuda = leerDeuda(body, { comprobanteId: fila.id, ruc: fila.emisor_ruc, nombre: proveedor, numero: numeroDeClave(fila.clave_acceso), fecha, total: Number(fila.importe_total ?? 0) });
  const lineas = await lineasDeCompra(fila);
  return aplicarCompra(tenantId, usuarioId, {
    clave: fila.clave_acceso, fecha, proveedorRuc: fila.emisor_ruc, proveedor, sumarStock, deuda,
    entradas: leerEntradas(body.lineas, lineas), lineas: lineas.map((l) => ({ ...l, costo: l.neto + l.otrosImpuestos })),
  });
}

type CompraRevisada = {
  clave: string; fecha: string; proveedorRuc: string; proveedor: string; sumarStock: boolean; deuda: DeudaCompra | null; entradas: Map<number, Entrada>;
  lineas: { linea: number; codigo: string; descripcion: string; cantidad: number; costo: number }[];
};

/** Costos, stock, cuenta por pagar y equivalencias en una sola transacción. `alReclamar` corre después de reservar la clave única. */
async function aplicarCompra(tenantId: string, usuarioId: string, { clave, fecha, proveedorRuc, proveedor, sumarStock, deuda, entradas, lineas }: CompraRevisada, alReclamar?: (tx: Tx) => Promise<unknown>) {
  // Un producto puede venir en varias líneas (por ejemplo, unidades de regalo a $0): su costo es el total entre todas.
  const productos = new Map<string, { unidades: number; costo: number }>();
  for (const linea of lineas) {
    const { productoId, unidades } = entradas.get(linea.linea)!;
    if (!productoId) continue;
    const previo = productos.get(productoId) ?? { unidades: 0, costo: 0 };
    productos.set(productoId, { unidades: previo.unidades + unidades, costo: previo.costo + linea.costo });
  }

  // Lo que no es inventario se registra después como gasto, con su propia forma de pago.
  const conDeuda = deuda !== null && productos.size > 0;
  if (conDeuda) await ensureCuentasTables();
  const ahora = new Date();
  const cuenta = await db.transaction(async (tx) => {
    try {
      // La clave única se reclama primero: un segundo envío falla antes de tocar el stock.
      await ejecutar(tx, 'INSERT INTO compras_inventario (id, tenant_id, clave_acceso, suma_stock, usuario_id, created_at) VALUES ($1,$2,$3,$4,$5,$6)',
        [randomUUID(), tenantId, clave, sumarStock, usuarioId, ahora]);
    } catch (error) {
      throw esDuplicado(error) ? yaRegistrada() : error;
    }
    await alReclamar?.(tx);

    // Orden fijo para que dos compras simultáneas no se bloqueen entre sí.
    for (const [productoId, { unidades, costo }] of [...productos].sort(([a], [b]) => a.localeCompare(b))) {
      const [producto] = await ejecutar<{ nombre: string; stock: string | number; tipo: string }>(tx,
        'SELECT nombre, stock, tipo FROM productos WHERE tenant_id = $1 AND id = $2 AND activo = true FOR UPDATE', [tenantId, productoId]);
      if (!producto) throw new CatalogoInvalido('Uno de los productos elegidos ya no está activo en esta empresa.');
      if (producto.tipo === 'servicio') throw new CatalogoInvalido(`«${producto.nombre}» es un servicio y no maneja inventario.`);
      if (costo > 0) {
        await ejecutar(tx, `INSERT INTO producto_costos (id, tenant_id, producto_id, fecha, costo_unitario, origen, clave_acceso, created_at)
          VALUES ($1,$2,$3,$4,$5,'COMPRA',$6,$7)`, [randomUUID(), tenantId, productoId, fecha, redondear(costo / unidades, 6), clave, ahora]);
      }
      if (!sumarStock) continue;
      const antes = Number(producto.stock);
      const cantidad = redondear(unidades, 2);
      const despues = redondear(antes + cantidad, 2);
      if (despues > STOCK_MAX) throw new CatalogoInvalido(`El stock de «${producto.nombre}» superaría el máximo permitido.`);
      await ejecutar(tx, `INSERT INTO inventario_movimientos
          (id, tenant_id, producto_id, tipo, cantidad, stock_antes, stock_despues, motivo, referencia, created_at)
        VALUES ($1,$2,$3,'ENTRADA',$4,$5,$6,$7,$8,$9)`,
        [randomUUID(), tenantId, productoId, cantidad, antes, despues, `Compra a ${proveedor}`.slice(0, 255), clave, ahora]);
      await ejecutar(tx, 'UPDATE productos SET stock = $1, updated_at = $2 WHERE tenant_id = $3 AND id = $4', [despues, ahora, tenantId, productoId]);
    }

    const equivalencias = new Map(lineas.map((linea) => [codigoProveedor(linea), { ...entradas.get(linea.linea)!, cantidad: linea.cantidad }]));
    for (const [codigo, { productoId, unidades, cantidad }] of equivalencias) {
      await ejecutar(tx, 'DELETE FROM proveedor_productos WHERE tenant_id = $1 AND proveedor_ruc = $2 AND codigo_proveedor = $3', [tenantId, proveedorRuc, codigo]);
      await ejecutar(tx, `INSERT INTO proveedor_productos (id, tenant_id, proveedor_ruc, codigo_proveedor, producto_id, factor, updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [randomUUID(), tenantId, proveedorRuc, codigo, productoId, productoId && cantidad > 0 ? redondear(unidades / cantidad, 6) : 1, ahora]);
    }
    return conDeuda ? crearCuentaDeCompra(tx, tenantId, deuda) : null;
  });
  return { cuentaPorPagar: cuenta && (cuenta.creada ? 'CREADA' as const : 'EXISTENTE' as const), productos: productos.size, omitidas: [...entradas.values()].filter(({ productoId }) => !productoId).length, sumaStock: sumarStock };
}

const leerNumero = (value: unknown, max: number, decimales: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? redondear(value, decimales) : null;

/** Compra sin XML: los datos salen de la foto y el usuario ya los revisó. */
export async function registrarCompraFoto(tenantId: string, ruc: string, usuarioId: string, body: Record<string, unknown>, hoy: string) {
  await exigirCostos();
  if (!await fotoDisponible()) throw new CatalogoSinMigrar('028_compras_foto');
  if (typeof body.sumarStock !== 'boolean') throw new CatalogoInvalido('Elige si la compra suma al stock o solo registra el costo.');
  const proveedorRuc = String(body.ruc ?? '').trim();
  if (!/^\d{13}$/.test(proveedorRuc)) throw new CatalogoInvalido('El RUC del proveedor debe tener 13 dígitos.');
  if (proveedorRuc === ruc) throw new CatalogoInvalido('El RUC es el de tu empresa. Escribe el del proveedor.');
  const numero = normalizarNumero(body.numero);
  if (!numero) throw new CatalogoInvalido('Escribe el número como 001-001-000000123.');
  const proveedor = exigirTexto(body.proveedor, 255, 'Escribe el nombre del proveedor.');
  const fecha = leerFecha(body.fecha, 'La fecha');
  if (fecha > hoy) throw new CatalogoInvalido('La fecha no puede ser futura.');
  const total = leerMonto(body.total, 'El total');
  const iva = leerMonto(body.iva ?? 0, 'El IVA', { cero: true });
  if (iva >= total) throw new CatalogoInvalido('El IVA debe ser menor que el total.');

  const deuda = leerDeuda(body, { comprobanteId: null, ruc: proveedorRuc, nombre: proveedor, numero, fecha, total });

  const recibidas = Array.isArray(body.lineas) ? body.lineas as Record<string, unknown>[] : [];
  if (!recibidas.length || recibidas.length > MAX_LINEAS_FOTO) throw new CatalogoInvalido(`Registra entre 1 y ${MAX_LINEAS_FOTO} líneas.`);
  const lineas = recibidas.map((l, i) => {
    const cantidad = leerNumero(l?.cantidad, STOCK_MAX, 6), costo = leerNumero(l?.costoTotal, COSTO_MAX, 4);
    if (!cantidad || costo === null) throw new CatalogoInvalido(`Revisa la cantidad y el costo de la línea ${i + 1}.`);
    return { linea: i + 1, codigo: leerTexto(l.codigo, 50) ?? '', descripcion: exigirTexto(l.descripcion, 300, `Escribe la descripción de la línea ${i + 1}.`), cantidad, costo };
  });
  const suma = lineas.reduce((t, l) => t + l.costo, 0);
  if (Math.abs(suma - (total - iva)) > toleranciaLineas(lineas.length)) {
    throw new CatalogoInvalido(`Las líneas suman $${suma.toFixed(2)} y la factura sin IVA suma $${(total - iva).toFixed(2)}. Corrige el dato que no coincide.`);
  }
  const entradas = leerEntradas(recibidas.map((l, i) => ({ ...l, linea: i + 1 })), lineas);

  const clave = claveFoto(proveedorRuc, numero);
  const { facturaSistema, yaRegistrada: repetida } = await estadoDocumento(tenantId, ruc, clave);
  if (repetida) throw yaRegistrada();
  if (facturaSistema) throw new CatalogoInvalido('Esta factura ya está en Documentos. Regístrala desde la lista de compras para usar sus datos exactos.', 409);
  return aplicarCompra(tenantId, usuarioId, { clave, fecha, proveedorRuc, proveedor, sumarStock: body.sumarStock, deuda, entradas, lineas }, (tx) => ejecutar(tx,
    `INSERT INTO compras_foto (tenant_id, clave, proveedor_ruc, proveedor_nombre, numero, fecha, iva, total, lineas, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [tenantId, clave, proveedorRuc, proveedor, numero, fecha, iva, total,
      JSON.stringify(lineas.map(({ codigo, descripcion, cantidad, costo }) => ({ codigo, descripcion, cantidad, costoTotal: costo }))), new Date()]));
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
