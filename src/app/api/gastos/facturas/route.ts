import { NextResponse } from 'next/server';
import { acceso, rucEmpresa } from '@/app/api/_lib/operacion';
import { facturasParaGasto } from '@/services/sri-api/gastos';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

/** Facturas de proveedores que todavía no son gasto ni inventario. */
export async function GET(req: Request) {
  try {
    const { user, tenantId } = await acceso(req, 'cuentas-por-pagar');
    return NextResponse.json({ data: await facturasParaGasto(tenantId, await rucEmpresa(user, req)) });
  } catch (error) {
    return respuestaCatalogo(error, 'Gastos Invoices Error');
  }
}
