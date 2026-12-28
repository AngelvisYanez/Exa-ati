import { NextResponse } from 'next/server';
import { acceso, esAdministrador, leerCuerpo } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';
import { guardarPasarela, obtenerPasarela, quitarPasarela } from '@/services/sri-api/links-cobro';

async function accesoAdministrador(req: Request) {
  const sesion = await acceso(req, 'cuentas-por-cobrar');
  if (!esAdministrador(sesion.user)) throw new CatalogoInvalido('Solo un administrador puede cambiar la cuenta de PayPhone.', 403);
  return sesion;
}

/** Cuenta de PayPhone de la empresa. El token nunca se devuelve. */
export async function GET(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'cuentas-por-cobrar');
    return NextResponse.json({ data: { ...await obtenerPasarela(tenantId), puedeEditar: esAdministrador(user) } });
  } catch (error) {
    return respuestaCatalogo(error, 'Gateway Get Error');
  }
}

export async function PUT(req: Request) {
  try {
    const { user, tenantId } = await accesoAdministrador(req);
    await guardarPasarela(tenantId, user.sub, await leerCuerpo(req));
    return NextResponse.json({ success: true });
  } catch (error) {
    return respuestaCatalogo(error, 'Gateway Save Error');
  }
}

export async function DELETE(req: Request) {
  try {
    const { tenantId } = await accesoAdministrador(req);
    await quitarPasarela(tenantId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return respuestaCatalogo(error, 'Gateway Delete Error');
  }
}
