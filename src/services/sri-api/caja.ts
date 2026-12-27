/**
 * Turnos de caja (migración 027). Cada usuario tiene como máximo un turno abierto por empresa.
 * El efectivo esperado se calcula siempre en el servidor.
 */
import { randomUUID } from 'crypto';
import { CatalogoInvalido } from './catalogo-productos';
import { db } from './db';
import { esRechazado, exigirOperacion, exigirTexto, leerMonto, leerTexto, operacionDisponible } from './operacion-diaria';
import { ejecutar, esDuplicado, redondear, type Tx } from './sql-tx';

const EFECTIVO = '01';
const MAX_HISTORIAL = 20;
const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });

export type TipoMovimiento = 'VENTA' | 'INGRESO' | 'RETIRO' | 'GASTO';
export type MovimientoCaja = { id: string; tipo: TipoMovimiento; formaPago: string; monto: number; motivo: string; creadoEn: string; rechazada: boolean };
export type TotalesCaja = { ventasEfectivo: number; otrosCobros: number; ingresos: number; retiros: number; gastos: number; rechazadas: number; esperado: number };
export type TurnoAbierto = TotalesCaja & { id: string; montoInicial: number; abiertaEn: string; movimientos: MovimientoCaja[] };
export type TurnoCerrado = { id: string; usuario: string; abiertaEn: string; cerradaEn: string; montoInicial: number; esperado: number; contado: number; diferencia: number; nota: string | null };

type FilaSesion = { id: string; monto_inicial: string | number; abierta_en: string | Date };
type FilaMovimiento = { id: string; tipo: TipoMovimiento; forma_pago: string; monto: string | number; motivo: string; created_at: string | Date; estado: string | null };

const SIN_TURNO = 'Primero abre tu caja en Punto de venta → Caja.';
const SESION_ABIERTA = 'SELECT id, monto_inicial, abierta_en FROM caja_sesiones WHERE tenant_id = $1 AND abierta_por = $2';
/** El estado se lee en vivo: una venta que el SRI rechazó deja de sumar al efectivo esperado. */
const MOVIMIENTOS = `SELECT m.id, m.tipo, m.forma_pago, m.monto, m.motivo, m.created_at, c.estado
  FROM caja_movimientos m LEFT JOIN comprobantes c ON c.id = m.comprobante_id
  WHERE m.sesion_id = $1 ORDER BY m.created_at DESC, m.id`;

const iso = (value: string | Date) => new Date(value).toISOString();

const movimientoDesdeFila = (f: FilaMovimiento): MovimientoCaja => ({
  id: f.id, tipo: f.tipo, formaPago: f.forma_pago, monto: Number(f.monto), motivo: f.motivo, creadoEn: iso(f.created_at),
  rechazada: f.tipo === 'VENTA' && esRechazado(f.estado),
});

function calcularTotales(montoInicial: number, movimientos: MovimientoCaja[]): TotalesCaja {
  const sumar = (filtro: (m: MovimientoCaja) => boolean) => redondear(movimientos.filter(filtro).reduce((total, { monto }) => total + monto, 0), 2);
  const ventasEfectivo = sumar((m) => m.tipo === 'VENTA' && !m.rechazada && m.formaPago === EFECTIVO);
  const ingresos = sumar(({ tipo }) => tipo === 'INGRESO');
  const retiros = sumar(({ tipo }) => tipo === 'RETIRO');
  const gastos = sumar(({ tipo }) => tipo === 'GASTO');
  return {
    ventasEfectivo, ingresos, retiros, gastos,
    otrosCobros: sumar((m) => m.tipo === 'VENTA' && !m.rechazada && m.formaPago !== EFECTIVO),
    rechazadas: sumar(({ rechazada }) => rechazada),
    esperado: redondear(montoInicial + ventasEfectivo + ingresos - retiros - gastos, 2),
  };
}

export async function turnoAbierto(tenantId: string, usuarioId: string): Promise<TurnoAbierto | null> {
  await exigirOperacion();
  const sesion = await db.queryOne<FilaSesion>(SESION_ABIERTA, [tenantId, usuarioId]);
  if (!sesion) return null;
  const movimientos = (await db.queryAll<FilaMovimiento>(MOVIMIENTOS, [sesion.id])).map(movimientoDesdeFila);
  const montoInicial = Number(sesion.monto_inicial);
  return { id: sesion.id, montoInicial, abiertaEn: iso(sesion.abierta_en), ...calcularTotales(montoInicial, movimientos), movimientos };
}

/** Sin `usuarioId` se listan los turnos de toda la empresa. */
export async function turnosCerrados(tenantId: string, usuarioId?: string): Promise<TurnoCerrado[]> {
  await exigirOperacion();
  const filas = await db.queryAll<FilaSesion & { usuario_nombre: string; cerrada_en: string | Date; esperado: string | number; contado: string | number; nota_cierre: string | null }>(
    `SELECT id, usuario_nombre, monto_inicial, abierta_en, cerrada_en, esperado, contado, nota_cierre FROM caja_sesiones
     WHERE tenant_id = $1 AND cerrada_en IS NOT NULL ${usuarioId ? 'AND usuario_id = $2' : ''}
     ORDER BY cerrada_en DESC LIMIT ${MAX_HISTORIAL}`, usuarioId ? [tenantId, usuarioId] : [tenantId],
  );
  return filas.map((f) => ({
    id: f.id, usuario: f.usuario_nombre, abiertaEn: iso(f.abierta_en), cerradaEn: iso(f.cerrada_en), montoInicial: Number(f.monto_inicial),
    esperado: Number(f.esperado), contado: Number(f.contado), diferencia: redondear(Number(f.contado) - Number(f.esperado), 2), nota: f.nota_cierre,
  }));
}

export async function abrirCaja(tenantId: string, usuario: { id: string; nombre: string }, body: Record<string, unknown>): Promise<void> {
  await exigirOperacion();
  const inicial = leerMonto(body.montoInicial, 'El efectivo inicial', { cero: true });
  try {
    await db.query(
      'INSERT INTO caja_sesiones (id, tenant_id, usuario_id, usuario_nombre, abierta_por, monto_inicial, abierta_en) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [randomUUID(), tenantId, usuario.id, usuario.nombre.slice(0, 255), usuario.id, inicial, new Date()],
    );
  } catch (error) {
    throw esDuplicado(error) ? new CatalogoInvalido('Ya tienes una caja abierta. Ciérrala antes de abrir otra.', 409) : error;
  }
}

/** Bloquea el turno: así ningún movimiento entra mientras se cierra. */
async function bloquearTurno(tx: Tx, tenantId: string, usuarioId: string): Promise<FilaSesion | undefined> {
  return (await ejecutar<FilaSesion>(tx, `${SESION_ABIERTA} FOR UPDATE`, [tenantId, usuarioId]))[0];
}

type NuevoMovimiento = { tipo: TipoMovimiento; monto: number; motivo: string; formaPago?: string; comprobanteId?: string };

async function insertarMovimiento(tx: Tx, tenantId: string, sesionId: string, m: NuevoMovimiento): Promise<string> {
  const id = randomUUID();
  await ejecutar(tx, `INSERT INTO caja_movimientos (id, tenant_id, sesion_id, tipo, forma_pago, monto, motivo, comprobante_id, created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id, tenantId, sesionId, m.tipo, m.formaPago ?? EFECTIVO, m.monto, m.motivo.slice(0, 255), m.comprobanteId ?? null, new Date()]);
  return id;
}

/** Salida de efectivo por un gasto, dentro de la transacción que lo registra. */
export async function retirarParaGasto(tx: Tx, tenantId: string, usuarioId: string, monto: number, motivo: string): Promise<string> {
  const turno = await bloquearTurno(tx, tenantId, usuarioId);
  if (!turno) throw new CatalogoInvalido(`No tienes una caja abierta. ${SIN_TURNO}`, 409);
  return insertarMovimiento(tx, tenantId, turno.id, { tipo: 'GASTO', monto, motivo });
}

/** Un turno cerrado ya se contó: su gasto no puede desaparecer del cuadre. */
export async function devolverGasto(tx: Tx, tenantId: string, movimientoId: string): Promise<void> {
  const [turno] = await ejecutar<{ abierta_por: string | null }>(tx,
    `SELECT s.abierta_por FROM caja_sesiones s WHERE s.tenant_id = $1 AND s.id = (SELECT m.sesion_id FROM caja_movimientos m WHERE m.id = $2) FOR UPDATE`, [tenantId, movimientoId]);
  if (turno && !turno.abierta_por) {
    throw new CatalogoInvalido('Este gasto salió de una caja que ya se cerró, así que no se puede anular. Si te devolvieron el dinero, regístralo como ingreso en tu caja.', 409);
  }
  await ejecutar(tx, 'DELETE FROM caja_movimientos WHERE tenant_id = $1 AND id = $2', [tenantId, movimientoId]);
}

export async function registrarMovimiento(tenantId: string, usuarioId: string, body: Record<string, unknown>): Promise<void> {
  await exigirOperacion();
  if (body.tipo !== 'INGRESO' && body.tipo !== 'RETIRO') throw new CatalogoInvalido('Elige si es un ingreso o un retiro.');
  const tipo = body.tipo;
  const monto = leerMonto(body.monto, 'El monto');
  const motivo = exigirTexto(body.motivo, 255, 'Escribe el motivo del movimiento.');
  await db.transaction(async (tx) => {
    const turno = await bloquearTurno(tx, tenantId, usuarioId);
    if (!turno) throw new CatalogoInvalido(SIN_TURNO, 409);
    await insertarMovimiento(tx, tenantId, turno.id, { tipo, monto, motivo });
  });
}

export async function cerrarCaja(tenantId: string, usuarioId: string, body: Record<string, unknown>): Promise<{ esperado: number; contado: number; diferencia: number }> {
  await exigirOperacion();
  const contado = leerMonto(body.contado, 'El efectivo contado', { cero: true });
  const nota = leerTexto(body.nota, 300);
  return db.transaction(async (tx) => {
    const turno = await bloquearTurno(tx, tenantId, usuarioId);
    if (!turno) throw new CatalogoInvalido('No tienes una caja abierta.', 409);
    const movimientos = (await ejecutar<FilaMovimiento>(tx, MOVIMIENTOS, [turno.id])).map(movimientoDesdeFila);
    const { esperado } = calcularTotales(Number(turno.monto_inicial), movimientos);
    await ejecutar(tx, 'UPDATE caja_sesiones SET abierta_por = NULL, cerrada_en = $1, esperado = $2, contado = $3, nota_cierre = $4 WHERE id = $5',
      [new Date(), esperado, contado, nota, turno.id]);
    return { esperado, contado, diferencia: redondear(contado - esperado, 2) };
  });
}

/**
 * Anota una venta del punto de venta en el turno del cajero. Nunca lanza: la factura ya se emitió
 * y un error aquí invitaría a emitirla otra vez. Devuelve si quedó anotada.
 */
export async function anotarVenta(venta: { tenantId?: string | null; usuarioId?: string; comprobanteId?: string; formaPago: string; monto: number }): Promise<boolean> {
  const { tenantId, usuarioId, comprobanteId, formaPago } = venta;
  const monto = redondear(venta.monto, 2);
  if (!tenantId || !usuarioId || !comprobanteId || !(monto > 0)) return false;
  try {
    if (!await operacionDisponible()) return false;
    return await db.transaction(async (tx) => {
      const turno = await bloquearTurno(tx, tenantId, usuarioId);
      if (!turno) return false;
      await insertarMovimiento(tx, tenantId, turno.id, { tipo: 'VENTA', monto, motivo: 'Venta del punto de venta', formaPago, comprobanteId });
      return true;
    });
  } catch (error) {
    console.error('[Caja] La venta no se anotó en el turno', error);
    return false;
  }
}

export async function consultarCaja(tenantId: string, usuarioId: string) {
  const turno = await turnoAbierto(tenantId, usuarioId);
  if (!turno) return { text: 'No tienes una caja abierta. Puedes abrirla en Punto de venta → Caja.', data: { data: [] } };
  return {
    text: `Tu caja debería tener ${usd.format(turno.esperado)} en efectivo. Para cerrarla, cuenta el dinero y regístralo en Punto de venta → Caja.`,
    data: {
      efectivoInicial: usd.format(turno.montoInicial), ventasEfectivo: usd.format(turno.ventasEfectivo), otrosIngresos: usd.format(turno.ingresos),
      retiros: usd.format(turno.retiros), gastosDeCaja: usd.format(turno.gastos), efectivoEsperado: usd.format(turno.esperado),
      advertencias: [
        turno.otrosCobros ? `Además cobraste ${usd.format(turno.otrosCobros)} con tarjeta o transferencia, que no están en el efectivo.` : '',
        turno.rechazadas ? `${usd.format(turno.rechazadas)} en ventas que el SRI no autorizó no se cuentan en el efectivo esperado.` : '',
      ].filter(Boolean),
    },
  };
}
