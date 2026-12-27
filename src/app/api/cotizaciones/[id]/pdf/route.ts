import { acceso, rucEmpresa } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { pdfCotizacion } from '@/services/sri-api/cotizaciones';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, tenantId } = await acceso(req, 'emitir');
    const { numero, pdf } = await pdfCotizacion(tenantId, (await params).id, await rucEmpresa(user, req));
    return new Response(new Uint8Array(pdf), {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="Cotizacion_${numero}.pdf"` },
    });
  } catch (error) {
    return respuestaCatalogo(error, 'Cotizaciones PDF Error');
  }
}
