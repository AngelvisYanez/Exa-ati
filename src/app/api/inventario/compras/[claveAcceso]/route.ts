import { NextResponse } from 'next/server';
import { detalleCompra } from '@/services/sri-api/compras';
import { accesoCompras } from '../../_lib/empresa';
import { respuestaCatalogo } from '../../_lib/respuesta';

/** Líneas de una compra con el producto sugerido. Si falta el XML, lo pide una vez al SRI. */
export async function GET(req: Request, { params }: { params: Promise<{ claveAcceso: string }> }) {
  try {
    const { tenantId, ruc } = await accesoCompras(req);
    const { claveAcceso } = await params;
    return NextResponse.json({ data: await detalleCompra(tenantId, ruc, claveAcceso) });
  } catch (error) {
    return respuestaCatalogo(error, 'Compras Get Error');
  }
}
