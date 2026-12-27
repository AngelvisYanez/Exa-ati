import { NextResponse } from 'next/server';
import { hoyEcuador } from '@/services/sri-api/assistant-insights';
import { listarCostos, registrarCosto } from '@/services/sri-api/compras';
import { accesoInventario } from '../_lib/empresa';
import { respuestaCatalogo } from '../_lib/respuesta';

export async function GET(req: Request) {
  try {
    const { tenantId } = await accesoInventario(req);
    const productoId = new URL(req.url).searchParams.get('productoId') ?? '';
    return NextResponse.json({ data: await listarCostos(tenantId, productoId) });
  } catch (error) {
    return respuestaCatalogo(error, 'Costos List Error');
  }
}

/** Costo manual, para productos comprados antes de usar EXA-ATI. */
export async function POST(req: Request) {
  try {
    const { tenantId } = await accesoInventario(req);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    await registrarCosto(tenantId, body ?? {}, hoyEcuador());
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Costos Create Error');
  }
}
