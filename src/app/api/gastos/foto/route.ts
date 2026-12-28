import { NextResponse } from 'next/server';
import { acceso, leerCuerpo, limitarFotos, rucEmpresa } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { leerFacturaFoto } from '@/services/sri-api/factura-foto';

/** Lee la foto de una factura y devuelve un borrador para revisar. No guarda la foto ni registra el gasto. */
export async function POST(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'cuentas-por-pagar');
    limitarFotos(user.sub);
    const { imagen } = await leerCuerpo(req);
    return NextResponse.json({ data: await leerFacturaFoto(tenantId, await rucEmpresa(user, req).catch(() => null), imagen) });
  } catch (error) {
    return respuestaCatalogo(error, 'Gastos Photo Error');
  }
}
