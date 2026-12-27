/** Disponibilidad y validaciones comunes de caja, gastos y cotizaciones (migración 027). */
import { CatalogoInvalido, CatalogoSinMigrar } from './catalogo-productos';
import { db } from './db';
import { redondear } from './sql-tx';

const REINTENTO_MS = 60_000;
const MONTO_MAX = 99_999_999;
let disponible = false;
let revisadoEn = 0;

export async function operacionDisponible(): Promise<boolean> {
  if (disponible) return true;
  if (Date.now() - revisadoEn < REINTENTO_MS) return false;
  const fila = await db.queryOne<{ tablas: string | number }>(
    `SELECT COUNT(*) AS tablas FROM information_schema.tables
     WHERE table_schema = ${process.env.DATABASE_URL ? 'current_schema()' : 'DATABASE()'}
       AND table_name IN ('caja_sesiones', 'caja_movimientos', 'gastos', 'cotizaciones', 'cotizacion_lineas')`,
  );
  revisadoEn = Date.now();
  disponible = Number(fila?.tablas) === 5;
  return disponible;
}

export async function exigirOperacion(): Promise<void> {
  if (!await operacionDisponible()) throw new CatalogoSinMigrar('027_caja_gastos_cotizaciones');
}

export const esUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function leerMonto(value: unknown, nombre: string, { cero = false } = {}): number {
  const monto = typeof value === 'number' ? value : NaN;
  if (!Number.isFinite(monto) || monto > MONTO_MAX || monto < (cero ? 0 : 0.01) || Math.abs(redondear(monto, 2) - monto) > 1e-9) {
    throw new CatalogoInvalido(`${nombre} debe ser un número ${cero ? 'mayor o igual a 0' : 'mayor a 0'} y con hasta 2 decimales.`);
  }
  return redondear(monto, 2);
}

export function leerTexto(value: unknown, max: number): string | null {
  const texto = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return texto ? texto.slice(0, max) : null;
}

export function exigirTexto(value: unknown, max: number, mensaje: string): string {
  const texto = leerTexto(value, max);
  if (!texto) throw new CatalogoInvalido(mensaje);
  return texto;
}

export function leerFecha(value: unknown, nombre: string): string {
  const fecha = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : null;
  if (!fecha || Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== value) throw new CatalogoInvalido(`${nombre} no es válida.`);
  return value as string;
}

/**
 * Estados en que el SRI no aceptó el documento: no hay factura vigente.
 * ERROR (sin conexión o sin respuesta) y DUPLICADO (la clave ya existe) quedan fuera: el SRI pudo recibirla.
 */
export const ESTADOS_RECHAZADOS = ['DEVUELTA', 'RECHAZADO', 'RECHAZADA', 'NO AUTORIZADO', 'NO_AUTORIZADO', 'DOCUMENTO_INVALIDO', 'ANULADO'] as const;
export const esRechazado = (estado: string | null | undefined) => (ESTADOS_RECHAZADOS as readonly string[]).includes(String(estado ?? ''));
