import { NextResponse } from 'next/server';
import { acceso } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { validarIdentificacion } from '@/components/comprobantes/identificacion';
import { rateLimit } from '@/lib/rate-limit';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';
import { buscarContribuyente } from '@/services/sri-api/contribuyente';

export async function GET(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'contactos');
    const ruc = new URL(req.url).searchParams.get('ruc')?.trim() ?? '';
    const formato = validarIdentificacion('04', ruc);
    if (!formato.valido) throw new CatalogoInvalido(`Revisa el RUC: ${formato.ayuda}`);
    if (!rateLimit(`contribuyente:${user.sub}`, { limit: 20, windowMs: 60_000 }).ok) throw new CatalogoInvalido('Espera un momento antes de consultar otro RUC.', 429);
    return NextResponse.json(await buscarContribuyente(tenantId, ruc));
  } catch (error) {
    return respuestaCatalogo(error, 'Contribuyente Error');
  }
}
