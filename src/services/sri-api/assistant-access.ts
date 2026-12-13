import { getBillingStatusForTenant } from '@/services/billing/subscription-lifecycle';
import { MODULE_CODES } from '@/lib/modules-catalog';
import { getPlan } from '@/lib/plans';
import { verifyAuth } from './auth-helper';
import { db } from './db';

export class AssistantError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function getAssistantAccess(request: Request) {
  const session = await verifyAuth(request);
  if (session.type === 'integration') throw new AssistantError(403, 'Inicia sesión para usar el asistente.');
  const user = await db.queryOne<{ rol: string; tenant_id: string | null; activo: boolean; updated_at: Date | string | null }>(
    'SELECT rol, tenant_id, activo, updated_at FROM usuarios WHERE id = $1', [session.sub],
  );
  if (!user?.activo || !user.tenant_id || user.tenant_id !== session.tenantId || user.rol !== session.rol) {
    throw new AssistantError(403, 'La sesión cambió. Vuelve a abrir el asistente desde tu empresa activa.');
  }
  const tenantId = user.tenant_id;
  const tenant = await db.queryOne<{ nombre: string }>('SELECT nombre FROM tenants WHERE id = $1 AND activo = true', [tenantId]);
  if (!tenant) throw new AssistantError(403, 'La empresa activa no está disponible.');

  const billing = await getBillingStatusForTenant(tenantId);
  const admin = user.rol === 'SUPERADMIN';
  const legacyMysql = !process.env.DATABASE_URL && !billing;
  if (!admin && !legacyMysql && (!billing || !['activo', 'gracia'].includes(billing.planEstado))) {
    throw new AssistantError(403, 'Activa o renueva tu suscripción para operar con el asistente.');
  }
  if (!admin && !legacyMysql) {
    const memberships = await db.queryAll<{ tenant_id: string; activo: boolean }>(
      'SELECT tenant_id, activo FROM tenant_usuarios WHERE usuario_id = $1', [session.sub],
    );
    if (memberships.length && !memberships.some((membership) => membership.tenant_id === tenantId && membership.activo)) {
      throw new AssistantError(403, 'Ya no tienes acceso a la empresa activa.');
    }
  }

  const modules = admin ? [...MODULE_CODES] : await resolveAssistantModules(user.rol, billing?.planCodigo ?? null, legacyMysql);
  if (!modules.includes('chat')) throw new AssistantError(403, 'Tu rol o plan no tiene acceso al asistente operativo.');
  const sessionVersion = user.updated_at instanceof Date ? user.updated_at.toISOString() : String(user.updated_at ?? '');
  return { userId: session.sub, email: session.email, tenantId, company: tenant.nombre, modules: new Set<string>(modules), sessionVersion };
}

async function resolveAssistantModules(role: string, plan: string | null, legacyMysql: boolean) {
  if (legacyMysql) {
    const rows = await db.queryAll<{ codigo: string }>(
      `SELECT m.codigo FROM rol_modulos rm JOIN modulos m ON m.codigo = rm.modulo_codigo AND m.activo = true
       JOIN roles r ON r.codigo = rm.rol_codigo AND r.activo = true WHERE r.codigo = $1`, [role],
    );
    const allowed = getPlan(plan).modulos;
    return rows.map(({ codigo }) => codigo).filter((code) => allowed.includes(code));
  }
  const rows = await db.queryAll<{ codigo: string }>(
    `SELECT m.codigo FROM rol_modulos rm JOIN roles r ON r.codigo = rm.rol_codigo AND r.activo = true
     JOIN modulos m ON m.codigo = rm.modulo_codigo AND m.activo = true
     JOIN plan_modulos pm ON pm.modulo_codigo = m.codigo
     JOIN planes_suscripcion p ON p.codigo = pm.plan_codigo AND p.activo = true
     WHERE r.codigo = $1 AND p.codigo = $2`, [role, plan],
  );
  return rows.map(({ codigo }) => codigo);
}

export type AssistantAccess = Awaited<ReturnType<typeof getAssistantAccess>>;

export async function getAssistantIssuer(request: Request, tenantId: string) {
  const selected = request.headers.get('x-selected-ruc');
  const issuer = selected
    ? await db.queryOne<{ id: string; ruc: string }>(
      'SELECT id, ruc FROM emisores WHERE tenant_id = $1 AND ruc = $2 AND activo = true', [tenantId, selected],
    )
    : await db.queryOne<{ id: string; ruc: string }>(
      'SELECT id, ruc FROM emisores WHERE tenant_id = $1 AND activo = true ORDER BY created_at LIMIT 1', [tenantId],
    );
  if (!issuer) throw new AssistantError(422, 'Vincula y selecciona un RUC de la empresa en Configuración para continuar.');
  return issuer;
}
