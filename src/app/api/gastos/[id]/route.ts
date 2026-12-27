import { NextResponse } from 'next/server';
import { acceso } from '@/app/api/_lib/operacion';
import { anularGasto } from '@/services/sri-api/gastos';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';

/** Anula el gasto: deja de sumar, pero el registro se conserva. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { tenantId } = await acceso(req, 'cuentas-por-pagar');
    await anularGasto(tenantId, (await params).id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return respuestaCatalogo(error, 'Gastos Void Error');
  }
}
