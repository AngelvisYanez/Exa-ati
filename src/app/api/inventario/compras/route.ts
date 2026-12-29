import { NextResponse } from 'next/server';
import { listarCompras, registrarCompra } from '@/services/sri-api/compras';
import { accesoCompras, exigirPermisoCredito } from '../_lib/empresa';
import { respuestaCatalogo } from '../_lib/respuesta';

/** Facturas de proveedores de los últimos 90 días, por registrar o ya registradas. */
export async function GET(req: Request) {
  try {
    const { tenantId, ruc } = await accesoCompras(req);
    const { searchParams } = new URL(req.url);
    const data = await listarCompras(tenantId, ruc, {
      registradas: searchParams.get('estado') === 'registradas',
      termino: searchParams.get('termino')?.trim().slice(0, 100) ?? '',
    });
    return NextResponse.json({ data });
  } catch (error) {
    return respuestaCatalogo(error, 'Compras List Error');
  }
}

export async function POST(req: Request) {
  try {
    const { user, tenantId, ruc } = await accesoCompras(req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    await exigirPermisoCredito(user, body ?? {});
    const data = await registrarCompra(tenantId, ruc, user.sub, body ?? {});
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Compras Create Error');
  }
}
