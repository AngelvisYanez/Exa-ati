import { verifyAuth } from '@/services/sri-api/auth-helper';
import { getConnectorStatus } from '@/services/scraping/local-connector';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Estado del conector local para el header (sesión de usuario ATI). */
export async function GET(req: Request) {
  try {
    const user = await verifyAuth(req);
    if (!user.tenantId) {
      return Response.json({ error: 'Usuario sin empresa' }, { status: 403 });
    }
    const status = await getConnectorStatus(user.tenantId);
    return Response.json(status);
  } catch {
    return Response.json({ error: 'No autorizado' }, { status: 401 });
  }
}
