import { NextResponse } from 'next/server';
import { leerCuerpo, limitarFotos } from '@/app/api/_lib/operacion';
import { hoyEcuador } from '@/services/sri-api/assistant-insights';
import { registrarCompraFoto, sugerirLineas } from '@/services/sri-api/compras';
import { leerFacturaFoto } from '@/services/sri-api/factura-foto';
import { accesoCompras, exigirPermisoCredito } from '../../_lib/empresa';
import { respuestaCatalogo } from '../../_lib/respuesta';

/** Lee la foto de una factura y devuelve un borrador con productos sugeridos. No guarda la foto ni registra la compra. */
export async function POST(req: Request) {
  try {
    const { user, tenantId, ruc } = await accesoCompras(req);
    limitarFotos(user.sub);
    const { imagen } = await leerCuerpo(req);
    const borrador = await leerFacturaFoto(tenantId, ruc, imagen);
    const sugerencias = borrador.ruc ? await sugerirLineas(tenantId, borrador.ruc, borrador.lineas.map((l) => ({ ...l, cantidad: l.cantidad ?? 0 }))) : [];
    return NextResponse.json({ data: { ...borrador, lineas: borrador.lineas.map((l, i) => ({ ...l, sugerencia: sugerencias[i] ?? null })) } });
  } catch (error) {
    return respuestaCatalogo(error, 'Compras Photo Error');
  }
}

/** Registra la compra ya revisada por el usuario. */
export async function PUT(req: Request) {
  try {
    const { user, tenantId, ruc } = await accesoCompras(req);
    const body = await leerCuerpo(req);
    await exigirPermisoCredito(user, body);
    return NextResponse.json({ data: await registrarCompraFoto(tenantId, ruc, user.sub, body, hoyEcuador()) }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Compras Photo Create Error');
  }
}
