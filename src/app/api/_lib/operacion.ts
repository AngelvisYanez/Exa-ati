import { requireTenantId, verifyAuth } from '@/services/sri-api/auth-helper';
import { rateLimit } from '@/lib/rate-limit';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';
import { requireModule } from '@/services/sri-api/rbac';
import { getUserRuc } from '@/services/sri-api/user-resolver';

/** Sesión, empresa activa y permiso del módulo para caja, gastos y cotizaciones. */
export async function acceso(req: Request, modulo: 'pos' | 'cuentas-por-pagar' | 'emitir' | 'cuentas-por-cobrar') {
  const user = await verifyAuth(req);
  await requireModule(user, modulo);
  return { user, tenantId: requireTenantId(user) };
}

export async function leerCuerpo(req: Request): Promise<Record<string, unknown>> {
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new CatalogoInvalido('Los datos enviados no son válidos.');
  return body as Record<string, unknown>;
}

export const rucEmpresa = (user: Parameters<typeof getUserRuc>[0], req: Request) => getUserRuc(user, req).catch(() => {
  throw new CatalogoInvalido('Vincula el RUC de la empresa en Configuración para continuar.');
});

/** Cada lectura de foto consume el proveedor de IA de la empresa. */
export function limitarFotos(usuarioId: string) {
  if (!rateLimit(`foto:${usuarioId}`, { limit: 10, windowMs: 60_000 }).ok) throw new CatalogoInvalido('Espera un momento antes de leer otra foto.', 429);
}

/** Quien cambia la cuenta de cobro decide a dónde va el dinero: solo un administrador. */
export const esAdministrador = ({ rol }: { rol: string }) => rol === 'ADMIN' || rol === 'SUPERADMIN';
