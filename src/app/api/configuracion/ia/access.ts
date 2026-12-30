import { IA_CONFIG_ROLES } from '@/lib/ia-config-access';
import { requireTenantId, verifyAuth } from '@/services/sri-api/auth-helper';

export async function requireIaConfigTenant(req: Request) {
  const user = await verifyAuth(req);
  if (user.type === 'integration' || !IA_CONFIG_ROLES.includes(user.rol)) {
    throw new Error('Acceso denegado: Solo los administradores pueden configurar la IA.');
  }
  return requireTenantId(user);
}

export function iaConfigError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith('No autorizado')) return Response.json({ success: false, message }, { status: 401 });
  if (message.startsWith('Acceso denegado')) return Response.json({ success: false, message }, { status: 403 });
  return Response.json({ success: false, message: fallback }, { status: 500 });
}
