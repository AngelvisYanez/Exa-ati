/**
 * Identidad de una factura registrada sin XML. La clave sale del RUC y del número,
 * los mismos datos que lleva la clave de acceso: así se reconoce si después llega el XML.
 */
import { db } from './db';
import { operacionDisponible } from './operacion-diaria';

export const PREFIJO_FOTO = 'FOTO-';

/** «1-1-123» o 15 dígitos seguidos pasan a 001-001-000000123. */
export function normalizarNumero(value: unknown): string | null {
  const texto = typeof value === 'string' ? value.trim() : '';
  const partes = /^\d{15}$/.test(texto) ? [texto.slice(0, 3), texto.slice(3, 6), texto.slice(6)] : texto.split(/\s*[-–]\s*/);
  const anchos = [3, 3, 9];
  if (partes.length !== 3 || partes.some((p, i) => !/^\d+$/.test(p) || p.length > anchos[i]) || !Number(partes[2])) return null;
  return partes.map((p, i) => p.padStart(anchos[i], '0')).join('-');
}

export const claveFoto = (ruc: string, numero: string) => `${PREFIJO_FOTO}${ruc}-${numero.replaceAll('-', '')}`;
export const esClaveFoto = (value: unknown): value is string => typeof value === 'string' && /^FOTO-\d{13}-\d{15}$/.test(value);

/** Clave de foto equivalente a una clave de acceso guardada en `columna`. */
export const claveFotoSql = (columna: string) => `CONCAT('${PREFIJO_FOTO}', SUBSTRING(${columna}, 11, 13), '-', SUBSTRING(${columna}, 25, 15))`;

const MISMA_FACTURA = `(clave_acceso = $2 OR (LENGTH(clave_acceso) = 49 AND SUBSTRING(clave_acceso, 9, 2) = '01' AND ${claveFotoSql('clave_acceso')} = $3))`;

/** Busca la misma factura entre las recibidas por XML y entre lo ya registrado como inventario o gasto. */
export async function estadoDocumento(tenantId: string, rucEmpresa: string | null, clave: string): Promise<{ facturaSistema: string | null; yaRegistrada: boolean }> {
  const params = [tenantId, clave, clave];
  const [xml, compra, gasto] = await Promise.all([
    rucEmpresa ? db.queryOne<{ clave_acceso: string }>(
      `SELECT clave_acceso FROM comprobantes WHERE tenant_id = $1 AND receptor_identificacion = $2 AND emisor_ruc = $3 AND tipo = '01'
         AND estado IN ('AUTORIZADO', 'PROCESADO') AND ${claveFotoSql('clave_acceso')} = $4 LIMIT 1`, [tenantId, rucEmpresa, clave.slice(5, 18), clave]) : null,
    db.queryOne(`SELECT id FROM compras_inventario WHERE tenant_id = $1 AND ${MISMA_FACTURA} LIMIT 1`, params),
    operacionDisponible().then((si) => si ? db.queryOne(`SELECT id FROM gastos WHERE tenant_id = $1 AND ${MISMA_FACTURA} LIMIT 1`, params) : null),
  ]);
  return { facturaSistema: xml?.clave_acceso ?? null, yaRegistrada: Boolean(compra ?? gasto) };
}
