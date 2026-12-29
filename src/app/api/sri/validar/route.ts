import { NextResponse } from 'next/server';
import { acceso } from '@/app/api/_lib/operacion';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { ID_CONSUMIDOR_FINAL, validarIdentificacion } from '@/components/comprobantes/identificacion';

const deducirTipo = (n: string) => (n === ID_CONSUMIDOR_FINAL ? '07' : /^\d{10}$/.test(n) ? '05' : '04');

/** Revisa el formato y el dígito verificador. No consulta al SRI: para eso está /api/sri/contribuyente. */
export async function GET(req: Request) {
  try {
    await acceso(req, 'contactos');
    const params = new URL(req.url).searchParams;
    const numero = params.get('identificacion')?.trim() ?? '';
    const { valido, ayuda, advertencia } = validarIdentificacion(params.get('tipo') || deducirTipo(numero), numero);
    return NextResponse.json({ valido, mensaje: valido ? 'Identificación válida' : ayuda, advertencia });
  } catch (error) {
    return respuestaCatalogo(error, 'Validar Identificacion Error');
  }
}
