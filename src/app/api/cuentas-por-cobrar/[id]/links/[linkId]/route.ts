import { NextResponse } from 'next/server';
import { acceso, leerCuerpo } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';
import { anularLink, descartarDuda, verificarLink } from '@/services/sri-api/links-cobro';

type Contexto = { params: Promise<{ id: string; linkId: string }> };

/** `verificar` vuelve a preguntar a PayPhone. `descartar` cierra un pago en duda sin registrar un cobro. */
export async function POST(req: Request, { params }: Contexto) {
  try {
    const { tenantId } = await acceso(req, 'cuentas-por-cobrar');
    const { linkId } = await params;
    const { accion } = await leerCuerpo(req);
    if (accion === 'verificar') return NextResponse.json({ data: await verificarLink(tenantId, linkId) });
    if (accion !== 'descartar') throw new CatalogoInvalido('Elige verificar o descartar el pago.');
    await descartarDuda(tenantId, linkId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return respuestaCatalogo(error, 'Payment Links Check Error');
  }
}

export async function DELETE(req: Request, { params }: Contexto) {
  try {
    const { tenantId } = await acceso(req, 'cuentas-por-cobrar');
    await anularLink(tenantId, (await params).linkId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return respuestaCatalogo(error, 'Payment Links Void Error');
  }
}
