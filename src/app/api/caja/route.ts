import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { abrirCaja, turnoAbierto, turnosCerrados } from '@/services/sri-api/caja';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

/** Turno abierto del usuario e historial: propio, o de toda la empresa para administradores. */
export async function GET(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'pos');
    const [turno, historial] = await Promise.all([
      turnoAbierto(tenantId, user.sub),
      turnosCerrados(tenantId, user.rol === 'USER' ? user.sub : undefined),
    ]);
    return NextResponse.json({ data: { turno, historial } });
  } catch (error) {
    return respuestaCatalogo(error, 'Caja Get Error');
  }
}

export async function POST(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'pos');
    await abrirCaja(tenantId, { id: user.sub, nombre: user.email }, await leerCuerpo(req));
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Caja Open Error');
  }
}
