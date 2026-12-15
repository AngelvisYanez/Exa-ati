import { NextResponse } from "next/server";
import { verifyAuth, requireTenantId } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import { cuentaDeSuscripcion, verificarPagoBendo } from "@/services/billing/plan-unico";

/** Estado de un pago BENDO del propietario. Si sigue pendiente, lo verifica con Geopagos. */
export async function GET(req: Request) {
  try {
    const user = await verifyAuth(req);
    const tenantId = requireTenantId(user);
    const pagoId = new URL(req.url).searchParams.get("pagoId") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(pagoId)) {
      return NextResponse.json({ message: "Pago no válido." }, { status: 400 });
    }
    const cuenta = await cuentaDeSuscripcion(tenantId);
    const pago = cuenta && await db.queryOne<{ plan_codigo: string; periodo: string }>(
      `SELECT plan_codigo, periodo FROM pagos_suscripcion
       WHERE id = $1 AND cuenta_id = $2 AND usuario_id = $3 AND metodo_pago_codigo = 'BENDO'`,
      [pagoId, cuenta.id, user.sub],
    );
    if (!pago) return NextResponse.json({ message: "Pago no encontrado." }, { status: 404 });
    const { estado } = await verificarPagoBendo(pagoId);
    return NextResponse.json({ success: true, data: { estado, planCodigo: pago.plan_codigo, periodo: pago.periodo, pagoId } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error interno";
    const status = message.startsWith("No autorizado") ? 401 : 400;
    return NextResponse.json({ message }, { status });
  }
}
