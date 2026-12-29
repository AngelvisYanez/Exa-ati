import { requireTenantId, verifyAuth } from '@/services/sri-api/auth-helper';
import { requireModule } from '@/services/sri-api/rbac';
import { getUserRuc } from '@/services/sri-api/user-resolver';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';
import { esCredito } from '@/services/sri-api/compras';

export async function accesoInventario(req: Request) {
  const user = await verifyAuth(req);
  await requireModule(user, 'inventario');
  return { user, tenantId: requireTenantId(user) };
}

/** Una compra a crédito crea una cuenta por pagar: exige también ese módulo. */
export async function exigirPermisoCredito(user: Parameters<typeof requireModule>[0], body: Record<string, unknown>) {
  if (esCredito(body)) await requireModule(user, 'cuentas-por-pagar');
}

export async function accesoCompras(req: Request) {
  const acceso = await accesoInventario(req);
  const ruc = await getUserRuc(acceso.user, req).catch(() => {
    throw new CatalogoInvalido('Vincula el RUC de la empresa en Configuración para ver sus compras.');
  });
  return { ...acceso, ruc };
}
