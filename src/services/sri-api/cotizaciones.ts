/**
 * Cotizaciones (migración 027). No son documentos tributarios: para facturar una se abre
 * la pantalla de emisión con sus datos y el usuario la emite.
 */
import { randomUUID } from 'crypto';
import { COD_IVA, calcTotal, codigoIvaVigente, tarifaIva, type DetalleItem } from '@/components/emitir/factura-calculos';
import { BrandPdf } from '@/services/pdf/layout';
import { hoyEcuador } from './assistant-insights';
import { CatalogoInvalido } from './catalogo-productos';
import { db } from './db';
import { esRechazado, esUuid, exigirOperacion, exigirTexto, leerFecha, leerTexto } from './operacion-diaria';
import { loadEmisorMarca } from './ride-pdf';
import { ejecutar, fechaIso, redondear, type Tx } from './sql-tx';

const MAX_LISTADO = 100;
const MAX_LINEAS = 100;
const DIAS_VIGENCIA = 15;
const CANTIDAD_MAX = 99_999_999;
const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });

export type EstadoCotizacion = 'ABIERTA' | 'ACEPTADA' | 'RECHAZADA' | 'VENCIDA' | 'FACTURADA';
export type Cotizacion = {
  id: string; numero: string; fecha: string; validaHasta: string; cliente: string; identificacion: string | null;
  total: number; estado: EstadoCotizacion; factura: string | null;
};
export type CotizacionDetalle = Cotizacion & {
  tipoIdentificacion: string | null; email: string | null; direccion: string | null; notas: string | null;
  subtotal: number; descuento: number; iva: number; lineas: DetalleItem[];
};

type Fila = {
  id: string; numero: number | string; dia: string; vence: string; cliente_tipo_id: string | null; cliente_identificacion: string | null; cliente_nombre: string;
  cliente_email: string | null; cliente_direccion: string | null; notas: string | null; subtotal: string | number; descuento: string | number; iva: string | number;
  total: string | number; estado: 'ABIERTA' | 'ACEPTADA' | 'RECHAZADA'; comprobante_id: string | null; comprobante_estado: string | null; serie: string | null; secuencial: string | null;
};
const SELECT = `SELECT q.id, q.numero, ${fechaIso('q.fecha')} AS dia, ${fechaIso('q.valida_hasta')} AS vence, q.cliente_tipo_id, q.cliente_identificacion, q.cliente_nombre,
  q.cliente_email, q.cliente_direccion, q.notas, q.subtotal, q.descuento, q.iva, q.total, q.estado, q.comprobante_id, c.estado AS comprobante_estado, c.serie, c.secuencial
  FROM cotizaciones q LEFT JOIN comprobantes c ON c.id = q.comprobante_id`;

/** Una factura que el SRI rechazó no cuenta: la cotización se puede volver a facturar. */
const facturada = (f: Pick<Fila, 'comprobante_id' | 'comprobante_estado'>) => Boolean(f.comprobante_id) && !esRechazado(f.comprobante_estado);
const numeroVisible = (numero: number | string) => String(numero).padStart(6, '0');

function desdeFila(f: Fila, hoy: string): Cotizacion {
  const emitida = facturada(f);
  return {
    id: f.id, numero: numeroVisible(f.numero), fecha: f.dia, validaHasta: f.vence, cliente: f.cliente_nombre, identificacion: f.cliente_identificacion, total: Number(f.total),
    estado: emitida ? 'FACTURADA' : f.estado === 'ABIERTA' && f.vence < hoy ? 'VENCIDA' : f.estado,
    factura: emitida ? [f.serie, f.secuencial].filter(Boolean).join('-') || null : null,
  };
}

export async function listarCotizaciones(tenantId: string, termino = '', hoy = hoyEcuador()): Promise<Cotizacion[]> {
  await exigirOperacion();
  const params: unknown[] = [tenantId];
  let filtro = '';
  if (termino) {
    params.push(`%${termino.toLowerCase()}%`, `%${termino}%`, /^\d{1,9}$/.test(termino) ? Number(termino) : 0);
    filtro = "AND (LOWER(q.cliente_nombre) LIKE $2 OR COALESCE(q.cliente_identificacion, '') LIKE $3 OR q.numero = $4)";
  }
  const filas = await db.queryAll<Fila>(`${SELECT} WHERE q.tenant_id = $1 ${filtro} ORDER BY q.numero DESC LIMIT ${MAX_LISTADO}`, params);
  return filas.map((f) => desdeFila(f, hoy));
}

export async function obtenerCotizacion(tenantId: string, id: string, hoy = hoyEcuador()): Promise<CotizacionDetalle> {
  await exigirOperacion();
  const fila = esUuid(id) ? await db.queryOne<Fila>(`${SELECT} WHERE q.tenant_id = $1 AND q.id = $2`, [tenantId, id]) : null;
  if (!fila) throw new CatalogoInvalido('Cotización no encontrada.', 404);
  const lineas = await db.queryAll<{ codigo: string; descripcion: string; cantidad: string | number; precio: string | number; descuento: string | number; iva: string }>(
    'SELECT codigo, descripcion, cantidad, precio, descuento, iva FROM cotizacion_lineas WHERE cotizacion_id = $1 ORDER BY linea', [id],
  );
  return {
    ...desdeFila(fila, hoy), tipoIdentificacion: fila.cliente_tipo_id, email: fila.cliente_email, direccion: fila.cliente_direccion, notas: fila.notas,
    subtotal: Number(fila.subtotal), descuento: Number(fila.descuento), iva: Number(fila.iva),
    lineas: lineas.map((l) => ({ codigoPrincipal: l.codigo, descripcion: l.descripcion, cantidad: Number(l.cantidad), precioUnitario: Number(l.precio), descuento: Number(l.descuento), iva: codigoIvaVigente(l.iva) })),
  };
}

export function codigoIva(porcentaje: number): string {
  const tarifa = COD_IVA.find((item) => item.tarifa === porcentaje);
  if (!tarifa) throw new CatalogoInvalido(`La tarifa de IVA ${porcentaje} % no está disponible para facturar. Corrígela en Inventario.`);
  return tarifa.value;
}

type ProductoFila = { codigo: string; nombre: string; precio_unitario: string | number; iva_porcentaje: string | number };

/** Admite líneas completas (pantalla) o `productoId` y cantidad (asistente). Solo productos activos del catálogo, como en la factura. */
async function leerLineas(tenantId: string, value: unknown): Promise<DetalleItem[]> {
  const items = Array.isArray(value) ? value as Record<string, unknown>[] : [];
  if (!items.length) throw new CatalogoInvalido('Agrega al menos un producto o servicio.');
  if (items.length > MAX_LINEAS) throw new CatalogoInvalido(`Una cotización admite hasta ${MAX_LINEAS} líneas.`);
  const lineas: DetalleItem[] = [];
  for (const [i, item] of items.entries()) {
    const porId = item?.productoId !== undefined;
    if (porId && !esUuid(item.productoId)) throw new CatalogoInvalido(`Elige un producto en la línea ${i + 1}.`);
    const producto = await db.queryOne<ProductoFila>(
      `SELECT codigo, nombre, precio_unitario, iva_porcentaje FROM productos WHERE tenant_id = $1 AND ${porId ? 'id' : 'codigo'} = $2 AND activo = true`,
      [tenantId, porId ? item.productoId : String(item?.codigoPrincipal ?? '')],
    );
    if (!producto) throw new CatalogoInvalido(`El producto de la línea ${i + 1} no está activo en tu inventario.`);
    const linea: DetalleItem = {
      codigoPrincipal: producto.codigo,
      descripcion: leerTexto(item.descripcion, 300) ?? producto.nombre,
      cantidad: Number(item.cantidad),
      precioUnitario: item.precioUnitario === undefined ? Number(producto.precio_unitario) : Number(item.precioUnitario),
      descuento: Number(item.descuento ?? 0),
      iva: item.iva === undefined ? codigoIva(Number(producto.iva_porcentaje)) : codigoIvaVigente(String(item.iva)),
    };
    const valida = linea.cantidad > 0 && linea.cantidad <= CANTIDAD_MAX && redondear(linea.cantidad, 6) > 0
      && linea.precioUnitario > 0 && linea.precioUnitario <= CANTIDAD_MAX && redondear(linea.precioUnitario, 6) > 0
      && linea.descuento >= 0 && linea.descuento <= linea.cantidad * linea.precioUnitario && COD_IVA.some(({ value: v }) => v === linea.iva);
    if (!valida) throw new CatalogoInvalido(`Revisa la cantidad, el precio, el descuento y el IVA de la línea ${i + 1}.`);
    // Se calcula con lo mismo que se guarda, para que la factura cargada después dé el mismo total.
    lineas.push({ ...linea, cantidad: redondear(linea.cantidad, 6), precioUnitario: redondear(linea.precioUnitario, 6), descuento: redondear(linea.descuento, 2) });
  }
  return lineas;
}

function sumarDias(fecha: string, dias: number) {
  const value = new Date(`${fecha}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + dias);
  return value.toISOString().slice(0, 10);
}

async function leerCotizacion(tenantId: string, body: Record<string, unknown>, fechaBase: string) {
  const cliente = exigirTexto(body.cliente, 300, 'Escribe el nombre del cliente.');
  const identificacion = leerTexto(body.identificacion, 20);
  const tipo = leerTexto(body.tipoIdentificacion, 5);
  if (identificacion && !['04', '05', '06', '07', '08'].includes(tipo ?? '')) throw new CatalogoInvalido('Elige el tipo de identificación del cliente.');
  const email = leerTexto(body.email, 255);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CatalogoInvalido('El correo del cliente no es válido.');
  const validaHasta = leerFecha(body.validaHasta ?? sumarDias(fechaBase, DIAS_VIGENCIA), 'La fecha de vigencia');
  if (validaHasta < fechaBase) throw new CatalogoInvalido('La vigencia no puede terminar antes de la fecha de la cotización.');
  const lineas = await leerLineas(tenantId, body.lineas);
  const totales = calcTotal(lineas);
  if (!(totales.total > 0)) throw new CatalogoInvalido('El total de la cotización debe ser mayor a 0.');
  return {
    lineas, total: totales.total,
    campos: [validaHasta, identificacion ? tipo : null, identificacion, cliente, email, leerTexto(body.direccion, 300), leerTexto(body.notas, 1000), totales.sinImp, totales.desc, totales.conIVA, totales.total],
  };
}

async function guardarLineas(tx: Tx, id: string, lineas: DetalleItem[]) {
  for (const [i, l] of lineas.entries()) {
    await ejecutar(tx, 'INSERT INTO cotizacion_lineas (cotizacion_id, linea, codigo, descripcion, cantidad, precio, descuento, iva) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, i + 1, l.codigoPrincipal, l.descripcion, l.cantidad, l.precioUnitario, l.descuento, l.iva]);
  }
}

export async function crearCotizacion(tenantId: string, usuarioId: string, body: Record<string, unknown>, hoy = hoyEcuador()): Promise<{ id: string; numero: string; total: number }> {
  await exigirOperacion();
  const { campos, lineas, total } = await leerCotizacion(tenantId, body, hoy);
  const id = randomUUID();
  const ahora = new Date();
  const numero = await db.transaction(async (tx) => {
    // La fila de la empresa sirve de turno: dos cotizaciones a la vez no reciben el mismo número.
    await ejecutar(tx, 'SELECT id FROM tenants WHERE id = $1 FOR UPDATE', [tenantId]);
    const [fila] = await ejecutar<{ siguiente: string | number }>(tx, 'SELECT COALESCE(MAX(numero), 0) + 1 AS siguiente FROM cotizaciones WHERE tenant_id = $1', [tenantId]);
    const siguiente = Number(fila.siguiente);
    await ejecutar(tx, `INSERT INTO cotizaciones (id, tenant_id, numero, fecha, valida_hasta, cliente_tipo_id, cliente_identificacion, cliente_nombre, cliente_email, cliente_direccion, notas,
        subtotal, descuento, iva, total, usuario_id, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
      [id, tenantId, siguiente, hoy, ...campos, usuarioId, ahora, ahora]);
    await guardarLineas(tx, id, lineas);
    return siguiente;
  });
  return { id, numero: numeroVisible(numero), total };
}

/** Bloquea la cotización y rechaza el cambio si ya tiene una factura vigente. */
async function bloquearEditable(tx: Tx, tenantId: string, id: string) {
  const [fila] = await ejecutar<{ comprobante_id: string | null; dia: string }>(tx,
    `SELECT comprobante_id, ${fechaIso('fecha')} AS dia FROM cotizaciones WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, [tenantId, id]);
  if (!fila) throw new CatalogoInvalido('Cotización no encontrada.', 404);
  const [comprobante] = fila.comprobante_id ? await ejecutar<{ estado: string }>(tx, 'SELECT estado FROM comprobantes WHERE id = $1', [fila.comprobante_id]) : [];
  if (facturada({ comprobante_id: fila.comprobante_id, comprobante_estado: comprobante?.estado ?? null })) throw new CatalogoInvalido('Esta cotización ya se facturó y no se puede cambiar.', 409);
}

export async function editarCotizacion(tenantId: string, id: string, body: Record<string, unknown>): Promise<{ id: string; numero: string; total: number }> {
  const previa = await obtenerCotizacion(tenantId, id);
  const { campos, lineas, total } = await leerCotizacion(tenantId, body, previa.fecha);
  await db.transaction(async (tx) => {
    await bloquearEditable(tx, tenantId, id);
    // Una respuesta del cliente a la versión anterior no vale para la nueva.
    await ejecutar(tx, `UPDATE cotizaciones SET valida_hasta = $1, cliente_tipo_id = $2, cliente_identificacion = $3, cliente_nombre = $4, cliente_email = $5, cliente_direccion = $6, notas = $7,
      subtotal = $8, descuento = $9, iva = $10, total = $11, estado = 'ABIERTA', updated_at = $12 WHERE id = $13`, [...campos, new Date(), id]);
    await ejecutar(tx, 'DELETE FROM cotizacion_lineas WHERE cotizacion_id = $1', [id]);
    await guardarLineas(tx, id, lineas);
  });
  return { id, numero: previa.numero, total };
}

export async function cambiarEstado(tenantId: string, id: string, estado: unknown): Promise<void> {
  await exigirOperacion();
  if (estado !== 'ABIERTA' && estado !== 'ACEPTADA' && estado !== 'RECHAZADA') throw new CatalogoInvalido('Elige un estado válido.');
  if (!esUuid(id)) throw new CatalogoInvalido('Cotización no encontrada.', 404);
  await db.transaction(async (tx) => {
    await bloquearEditable(tx, tenantId, id);
    await ejecutar(tx, 'UPDATE cotizaciones SET estado = $1, updated_at = $2 WHERE id = $3', [estado, new Date(), id]);
  });
}

/** Se llama antes de tomar el secuencial: así un segundo intento no consume un número de factura. */
export async function exigirFacturable(tenantId: string | null | undefined, id: unknown): Promise<string> {
  if (!tenantId || typeof id !== 'string') throw new CatalogoInvalido('Cotización no encontrada.', 404);
  const cotizacion = await obtenerCotizacion(tenantId, id);
  if (cotizacion.estado === 'FACTURADA') throw new CatalogoInvalido(`La cotización ${cotizacion.numero} ya se facturó${cotizacion.factura ? ` con la factura ${cotizacion.factura}` : ''}.`, 409);
  return cotizacion.id;
}

/** Nunca lanza: la factura ya está creada y no debe repetirse por un error de enlace. */
export async function enlazarFactura(tenantId: string, id: string, comprobanteId: string | undefined): Promise<void> {
  if (!comprobanteId) return;
  try {
    await db.query("UPDATE cotizaciones SET comprobante_id = $1, estado = 'ACEPTADA', updated_at = $2 WHERE tenant_id = $3 AND id = $4", [comprobanteId, new Date(), tenantId, id]);
  } catch (error) {
    console.error('[Cotizaciones] La factura no se enlazó', error);
  }
}

const fechaCorta = (fecha: string) => fecha.split('-').reverse().join('/');

export async function pdfCotizacion(tenantId: string, id: string, ruc: string): Promise<{ numero: string; pdf: Buffer }> {
  const c = await obtenerCotizacion(tenantId, id);
  const [emisor, marca] = await Promise.all([
    db.queryOne<{ razon_social: string; nombre_comercial: string | null }>('SELECT razon_social, nombre_comercial FROM emisores WHERE tenant_id = $1 AND ruc = $2 AND activo = true', [tenantId, ruc]),
    loadEmisorMarca(ruc),
  ]);
  const doc = await BrandPdf.create({ ruc, razonSocial: emisor?.razon_social ?? '', nombreComercial: emisor?.nombre_comercial });
  const logo = marca?.logo ? await (marca.logoMime === 'image/png' ? doc.doc.embedPng(marca.logo) : doc.doc.embedJpg(marca.logo)).catch(() => null) : null;
  doc.drawHeader({ documentTitle: `COTIZACIÓN ${c.numero}`, subtitle: 'Este documento no es una factura ni tiene validez tributaria.', logo });
  doc.drawPanels(
    { title: 'CLIENTE', lines: [
      { label: 'Nombre', value: c.cliente },
      ...(c.identificacion ? [{ label: 'Identificación', value: c.identificacion }] : []),
      ...(c.email ? [{ label: 'Correo', value: c.email }] : []),
      ...(c.direccion ? [{ label: 'Dirección', value: c.direccion }] : []),
    ] },
    { title: 'COTIZACIÓN', lines: [
      { label: 'Fecha', value: fechaCorta(c.fecha) },
      { label: 'Válida hasta', value: fechaCorta(c.validaHasta) },
      ...(marca?.direccion ? [{ label: 'Dirección del vendedor', value: marca.direccion }] : []),
    ] },
  );
  const precio = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
  const cantidad = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 6 });
  const anchos = [70, 0, 55, 75, 62, 40, 75];
  anchos[1] = doc.contentWidth - anchos.reduce((a, b) => a + b, 0);
  doc.drawTable(
    ['Código', 'Descripción', 'Cantidad', 'Precio', 'Descuento', 'IVA', 'Subtotal'].map((header, i) => ({ header, width: anchos[i], align: i > 1 ? 'right' as const : 'left' as const })),
    c.lineas.map((l) => [l.codigoPrincipal, l.descripcion, cantidad.format(l.cantidad), precio.format(l.precioUnitario), usd.format(l.descuento), `${tarifaIva(l.iva)} %`, usd.format(l.cantidad * l.precioUnitario - l.descuento)]),
  );
  doc.drawAmountBox([
    ...(c.descuento ? [{ label: 'Descuento incluido', value: usd.format(c.descuento) }] : []),
    { label: 'Subtotal sin IVA', value: usd.format(c.subtotal) },
    { label: 'IVA', value: usd.format(c.iva) },
    { label: 'TOTAL', value: usd.format(c.total), strong: true },
  ]);
  if (c.notas) {
    doc.drawSectionTitle('Notas');
    doc.drawFields([{ label: '', value: c.notas }]);
  }
  return { numero: c.numero, pdf: await doc.toBuffer() };
}
