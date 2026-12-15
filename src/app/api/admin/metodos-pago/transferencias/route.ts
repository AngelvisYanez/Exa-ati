import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAuth } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import { CODIGOS_SUSCRIPCION_ATI } from "@/lib/plan-unico";
import { aprobarPagoPlanUnico } from "@/services/billing/plan-unico";

const review = z.object({ id: z.string().uuid(), importe: z.number().int().positive().optional(), aprobar: z.boolean() });

export async function GET(req: Request) {
  const user = await verifyAuth(req).catch(() => null);
  if (user?.rol !== "SUPERADMIN") return NextResponse.json({ message: "Acceso denegado." }, { status: 403 });
  const data = await db.queryAll(
    `SELECT p.id, t.nombre, p.referencia_bancaria AS referencia, p.monto_centavos AS importe,
            p.ruc_adicional AS adicional, p.periodo, p.created_at AS fecha
     FROM pagos_suscripcion p JOIN tenants t ON t.id = p.tenant_id
     WHERE p.plan_codigo = ANY($1::text[]) AND p.metodo_pago_codigo = 'TRANSFERENCIA' AND p.estado = 'pendiente'
     ORDER BY p.created_at, p.id LIMIT 100`, [CODIGOS_SUSCRIPCION_ATI],
  );
  return NextResponse.json({ data });
}

export async function POST(req: Request) {
  const user = await verifyAuth(req).catch(() => null);
  if (user?.rol !== "SUPERADMIN") return NextResponse.json({ message: "Acceso denegado." }, { status: 403 });
  const parsed = review.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Datos de revisión inválidos." }, { status: 400 });
  const { id, importe, aprobar } = parsed.data;
  try {
    if (aprobar) {
      if (importe === undefined) return NextResponse.json({ message: "Indica el importe recibido." }, { status: 400 });
      await aprobarPagoPlanUnico(id, { metodo: "TRANSFERENCIA", revisor: user.sub, importe });
    } else {
      await db.query(
        `UPDATE pagos_suscripcion SET estado = 'cancelado', revisado_por = $2, updated_at = NOW()
         WHERE id = $1 AND plan_codigo = ANY($3::text[]) AND metodo_pago_codigo = 'TRANSFERENCIA' AND estado = 'pendiente'`,
        [id, user.sub, CODIGOS_SUSCRIPCION_ATI],
      );
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "Error al revisar el pago." }, { status: 400 });
  }
}
