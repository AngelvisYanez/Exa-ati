import { esSuscripcionAti } from '@/lib/plan-unico';
import type { JwtPayload } from './auth-helper';
import { db } from './db';
import { getUserRuc } from './user-resolver';

export const esClaveAcceso = (clave: unknown): clave is string => typeof clave === 'string' && /^\d{49}$/.test(clave);

/**
 * Busca un comprobante solo si el usuario puede verlo, con la misma regla que el listado de Documentos.
 * Hay que llamarla antes de leer cualquier archivo por su clave.
 */
export async function buscarComprobanteVisible(
  user: JwtPayload,
  claveAcceso: string,
  req?: Request,
): Promise<{ id: string } | null> {
  if (user.rol === 'SUPERADMIN' && !esSuscripcionAti(user.planCodigo)) {
    return db.queryOne<{ id: string }>('SELECT id FROM comprobantes WHERE clave_acceso = ?', [claveAcceso]);
  }
  if (!user.tenantId) return null;
  if (esSuscripcionAti(user.planCodigo)) {
    return db.queryOne<{ id: string }>(
      'SELECT id FROM comprobantes WHERE clave_acceso = ? AND tenant_id = ?',
      [claveAcceso, user.tenantId],
    );
  }
  const ruc = await getUserRuc(user, req).catch(() => null);
  return db.queryOne<{ id: string }>(
    `SELECT id FROM comprobantes
     WHERE clave_acceso = ? AND (
       tenant_id = ? OR receptor_identificacion = ? OR emisor_ruc = ?
       OR emisor_id IN (SELECT id FROM emisores WHERE tenant_id = ? AND activo = true)
     )`,
    [claveAcceso, user.tenantId, ruc, ruc, user.tenantId],
  );
}
