import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { crearLink, listarLinks } from '@/services/sri-api/links-cobro';

type Contexto = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Contexto) {
  try {
    const { tenantId } = await acceso(req, 'cuentas-por-cobrar');
    return NextResponse.json({ data: await listarLinks(tenantId, (await params).id) });
  } catch (error) {
    return respuestaCatalogo(error, 'Payment Links List Error');
  }
}

/** Crea un link de cobro y anula el anterior de la misma cuenta. */
export async function POST(req: Request, { params }: Contexto) {
  try {
    const { user, tenantId } = await acceso(req, 'cuentas-por-cobrar');
    const data = await crearLink(tenantId, user.sub, (await params).id, await leerCuerpo(req));
    return NextResponse.json({ data, message: `Link de cobro creado. Compártelo con tu cliente: ${data.url}` }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Payment Links Create Error');
  }
}
