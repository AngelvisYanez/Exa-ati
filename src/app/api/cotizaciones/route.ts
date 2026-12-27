import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { crearCotizacion, listarCotizaciones } from '@/services/sri-api/cotizaciones';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

export async function GET(req: Request) {
  try {
    const { tenantId } = await acceso(req, 'emitir');
    return NextResponse.json({ data: await listarCotizaciones(tenantId, (new URL(req.url).searchParams.get('termino') ?? '').trim().slice(0, 100)) });
  } catch (error) {
    return respuestaCatalogo(error, 'Cotizaciones List Error');
  }
}

export async function POST(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'emitir');
    const data = await crearCotizacion(tenantId, user.sub, await leerCuerpo(req));
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Cotizaciones Create Error');
  }
}
