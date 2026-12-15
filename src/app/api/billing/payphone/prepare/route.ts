import { NextResponse } from "next/server";
import { verifyAuth, requireTenantId } from "@/services/sri-api/auth-helper";
import { resolvePlan } from "@/services/sri-api/plans-service";
import { isPayphoneConfigured, fromCentavos } from "@/services/billing/payphone";
import { isBendoConfigured } from "@/services/billing/bendo";
import { startSubscriptionCheckout } from "@/services/billing/subscription-checkout";
import { toPublicPlan } from "@/lib/public-plans";
import { z } from "zod";
import { PLANES_ATI, esSuscripcionAti, planAti } from "@/lib/plan-unico";
import { getPlan } from "@/lib/plans";
import { cuentaDeSuscripcion, iniciarPagoPlanUnico } from "@/services/billing/plan-unico";
import { getPlanCodigoForTenant } from "@/services/sri-api/membership";
import { db } from "@/services/sri-api/db";

const bodySchema = z.object({
  planCodigo: z.string().min(2).max(30),
  periodo: z.enum(["mensual", "anual"]).default("mensual"),
  empresaId: z.string().uuid().optional(),
  referenciaBancaria: z.string().trim().min(4).max(100).transform((v) => v.toUpperCase()).optional(),
  metodo: z.enum(["payphone", "bendo", "transferencia"]).optional(),
});

/** Inicia cobro PayPhone y devuelve URLs de pago. */
export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    const tenantId = requireTenantId(user);

    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Datos inválidos", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const cuenta = await cuentaDeSuscripcion(tenantId);
    if (cuenta?.propietario && cuenta.propietario !== user.sub && user.rol !== "SUPERADMIN") {
      return NextResponse.json({ message: "Solo el propietario gestiona los pagos." }, { status: 403 });
    }
    const codigo = cuenta?.codigo ?? await getPlanCodigoForTenant(tenantId);
    if (parsed.data.planCodigo !== codigo) {
      return NextResponse.json({ message: "El plan solicitado no está disponible para esta cuenta." }, { status: 403 });
    }
    if (cuenta && esSuscripcionAti(codigo)) {
      const data = await iniciarPagoPlanUnico({
        cuentaId: cuenta.id, usuarioId: user.sub, ...parsed.data,
      });
      return NextResponse.json({ success: true, data });
    }
    if (parsed.data.empresaId || parsed.data.referenciaBancaria || parsed.data.metodo === "bendo" || !isPayphoneConfigured()) {
      return NextResponse.json({ message: "Método de pago no disponible para este plan." }, { status: 400 });
    }
    const checkout = await startSubscriptionCheckout({
      tenantId,
      userId: user.sub,
      userEmail: user.email,
      planCodigo: parsed.data.planCodigo,
      periodo: parsed.data.periodo,
    });

    return NextResponse.json({
      success: true,
      data: {
        pagoId: checkout.pagoId,
        clientTransactionId: checkout.clientTransactionId,
        paymentUrl: checkout.paymentUrl,
        payWithCard: checkout.payWithCard,
        payWithPayPhone: checkout.payWithPayPhone,
        amount: fromCentavos(checkout.amountCents),
        amountCents: checkout.amountCents,
      },
    });
  } catch (error: unknown) {
    const duplicate = error && typeof error === "object" && "code" in error && error.code === "23505";
    const message = duplicate ? "Esta referencia bancaria ya está registrada."
      : error instanceof Error ? error.message : "Error interno";
    const status = message.startsWith("No autorizado")
      ? 401
      : message.includes("Acceso denegado")
        ? 403
        : duplicate ? 409 : 400;
    return NextResponse.json({ message }, { status });
  }
}

/** La oferta pública lista los planes ATI. La cuenta autenticada renueva el suyo. */
export async function GET(req: Request) {
  const configured = isPayphoneConfigured();
  const bendo = await isBendoConfigured();
  if (new URL(req.url).searchParams.get("cuenta") === "1") {
    try {
      const user = await verifyAuth(req);
      const tenantId = requireTenantId(user);
      const cuenta = await cuentaDeSuscripcion(tenantId);
      const codigo = cuenta?.codigo ?? await getPlanCodigoForTenant(tenantId);
      const plan = esSuscripcionAti(codigo) ? getPlan(codigo) : await resolvePlan(codigo);
      const pagos = cuenta?.propietario === user.sub && esSuscripcionAti(codigo)
        ? await db.queryAll(
          `SELECT id, estado, referencia_bancaria AS referencia, monto_centavos AS importe
           FROM pagos_suscripcion WHERE cuenta_id = $1 AND referencia_bancaria IS NOT NULL
           ORDER BY created_at DESC LIMIT 10`, [cuenta.id],
        )
        : [];
      const oferta = planAti(codigo);
      const consumos = cuenta && oferta
        ? await db.queryOne<{ emision: number; whatsapp: number }>(
          `SELECT COUNT(*) FILTER (WHERE concepto = 'emision')::int AS emision,
                  COUNT(*) FILTER (WHERE concepto = 'whatsapp')::int AS whatsapp
           FROM cuenta_consumos_ati WHERE cuenta_id = $1
           AND mes = date_trunc('month', NOW() AT TIME ZONE 'America/Guayaquil')::date`, [cuenta.id],
        )
        : null;
      return NextResponse.json({ configured, bendo, cuenta, pagos, consumos, plans: [toPublicPlan(plan)] });
    } catch {
      return NextResponse.json({ message: "No se pudo cargar la suscripción." }, { status: 403 });
    }
  }
  return NextResponse.json({
    configured,
    bendo,
    plans: PLANES_ATI.map(({ codigo }) => toPublicPlan(getPlan(codigo))),
  });
}
