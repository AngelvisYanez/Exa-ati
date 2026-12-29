import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAuth } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import { planAti } from "@/lib/plan-unico";
import { aprobarPagoPlanUnico, cerrarPagoEnRevision } from "@/services/billing/plan-unico";

const decision = z.object({ id: z.string().uuid(), activar: z.boolean() });
const denegado = () => NextResponse.json({ message: "Acceso denegado." }, { status: 403 });

/** Pagos BENDO que llegaron con un importe distinto al esperado. */
export async function GET(req: Request) {
  const user = await verifyAuth(req).catch(() => null);
  if (user?.rol !== "SUPERADMIN") return denegado();
  try {
    const filas = await db.queryAll<{ plan: string; esperado: number | string; adicional: boolean | number; otroPago: boolean | number }>(
      `SELECT p.id, COALESCE(c.nombre, t.nombre) AS cuenta, t.nombre AS empresa, p.plan_codigo AS plan, p.periodo,
              p.ruc_adicional AS adicional, p.monto_centavos AS esperado, p.decline_reason AS motivo,
              p.bendo_transaction_id AS transaccion, p.created_at AS fecha,
              EXISTS (SELECT 1 FROM pagos_suscripcion a WHERE a.cuenta_id = p.cuenta_id AND a.estado = 'aprobado'
                AND a.ruc_adicional = p.ruc_adicional AND (NOT p.ruc_adicional OR a.tenant_id = p.tenant_id)
                AND a.confirmed_at > p.created_at) AS "otroPago"
       FROM pagos_suscripcion p JOIN tenants t ON t.id = p.tenant_id LEFT JOIN cuentas c ON c.id = p.cuenta_id
       WHERE p.metodo_pago_codigo = 'BENDO' AND p.estado = 'en_revision'
       ORDER BY p.created_at, p.id LIMIT 100`);
    return NextResponse.json({ data: filas.map((f) => ({
      ...f, plan: planAti(f.plan)?.nombre ?? f.plan, esperado: Number(f.esperado), adicional: Boolean(f.adicional), otroPago: Boolean(f.otroPago),
    })) });
  } catch (error) {
    console.error("[pagos en revisión]", error);
    return NextResponse.json({ message: "No se pudieron cargar los pagos." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await verifyAuth(req).catch(() => null);
  if (user?.rol !== "SUPERADMIN") return denegado();
  const parsed = decision.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Datos de revisión inválidos." }, { status: 400 });
  const { id, activar } = parsed.data;
  try {
    if (activar) await aprobarPagoPlanUnico(id, { metodo: "BENDO", revisor: user.sub });
    else if (!await cerrarPagoEnRevision(id, user.sub)) throw new Error("El pago ya no está en revisión.");
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "No se pudo resolver el pago." }, { status: 409 });
  }
}
