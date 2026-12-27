import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { registrarMovimiento } from '@/services/sri-api/caja';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

export async function POST(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'pos');
    await registrarMovimiento(tenantId, user.sub, await leerCuerpo(req));
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Caja Movement Error');
  }
}
