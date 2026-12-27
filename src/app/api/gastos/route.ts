import { NextResponse } from 'next/server';
import { acceso, leerCuerpo, rucEmpresa } from '@/app/api/_lib/operacion';
import { leerMes, listarGastos, registrarGasto } from '@/services/sri-api/gastos';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

export async function GET(req: Request) {
  try {
    const { tenantId } = await acceso(req, 'cuentas-por-pagar');
    return NextResponse.json({ data: await listarGastos(tenantId, leerMes(new URL(req.url).searchParams.get('mes'))) });
  } catch (error) {
    return respuestaCatalogo(error, 'Gastos List Error');
  }
}

export async function POST(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'cuentas-por-pagar');
    const data = await registrarGasto(tenantId, user.sub, await leerCuerpo(req), () => rucEmpresa(user, req));
    return NextResponse.json({ data }, { status: 201 });
  } catch (error) {
    return respuestaCatalogo(error, 'Gastos Create Error');
  }
}
