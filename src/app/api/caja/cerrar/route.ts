import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { cerrarCaja } from '@/services/sri-api/caja';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

export async function POST(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'pos');
    return NextResponse.json({ data: await cerrarCaja(tenantId, user.sub, await leerCuerpo(req)) });
  } catch (error) {
    return respuestaCatalogo(error, 'Caja Close Error');
  }
}
