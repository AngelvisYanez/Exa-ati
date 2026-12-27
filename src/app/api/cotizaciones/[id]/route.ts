import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { cambiarEstado, editarCotizacion, obtenerCotizacion } from '@/services/sri-api/cotizaciones';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { tenantId } = await acceso(req, 'emitir');
    return NextResponse.json({ data: await obtenerCotizacion(tenantId, (await params).id) });
  } catch (error) {
    return respuestaCatalogo(error, 'Cotizaciones Get Error');
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { tenantId } = await acceso(req, 'emitir');
    return NextResponse.json({ data: await editarCotizacion(tenantId, (await params).id, await leerCuerpo(req)) });
  } catch (error) {
    return respuestaCatalogo(error, 'Cotizaciones Update Error');
  }
}

/** Respuesta del cliente: ABIERTA, ACEPTADA o RECHAZADA. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { tenantId } = await acceso(req, 'emitir');
    await cambiarEstado(tenantId, (await params).id, (await leerCuerpo(req)).estado);
    return NextResponse.json({ success: true });
  } catch (error) {
    return respuestaCatalogo(error, 'Cotizaciones Status Error');
  }
}
