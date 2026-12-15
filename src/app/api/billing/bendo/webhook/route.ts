import { NextResponse } from "next/server";
import { db } from "@/services/sri-api/db";
import { parseBendoWebhook } from "@/services/billing/bendo";
import { verificarPagoBendo } from "@/services/billing/plan-unico";

/**
 * Webhook BENDO / Geopagos (webhook_version V4).
 * - Responde 200 si procesó o ya había procesado el evento (idempotente por data.transaction.id).
 * - Antes de aprobar consulta GET /api/v4/payments/links/{id}: el webhook no trae firma.
 * - Responde 500 ante errores inesperados para que Geopagos reintente.
 */
function ok(detail: string) {
  return NextResponse.json({ ok: true, detail });
}

export async function POST(req: Request) {
  let payload: Record<string, unknown>;
  try {
    const json = await req.json();
    if (!json || typeof json !== "object" || Array.isArray(json)) return ok("invalid_json");
    payload = json as Record<string, unknown>;
  } catch {
    return ok("invalid_json");
  }

  const evento = parseBendoWebhook(payload);
  if (!evento.transactionId) return ok("missing_transaction_id");

  try {
    const pago = evento.paymentLinkId
      ? await db.queryOne<{ id: string; estado: string }>(
        `SELECT id, estado FROM pagos_suscripcion
         WHERE bendo_payment_link_id = $1 AND metodo_pago_codigo = 'BENDO'`,
        [evento.paymentLinkId],
      )
      : null;

    const aprobado = evento.evento === "TransactionCompleted"
      && evento.txStatus.toLowerCase() === "approved"
      && evento.orderStatus.toUpperCase() === "SUCCESS";

    if (pago && aprobado) {
      // Si la verificación falla lanza y Geopagos reintenta; el evento aún no queda registrado.
      const resultado = await verificarPagoBendo(pago.id, {
        transaccion: evento.transactionId,
        autorizacion: evento.authorizationCode,
      });
      if (resultado.estado !== "aprobado") {
        console.warn("[bendo/webhook] pago no confirmado por el link", { pagoId: pago.id });
      }
    } else if (pago && evento.evento === "IntentCancelled") {
      const estado = evento.orderStatus.toUpperCase() === "EXPIRED" ? "expirado" : "cancelado";
      await db.query(
        `UPDATE pagos_suscripcion SET estado = $2, decline_reason = COALESCE($3, decline_reason), updated_at = NOW()
         WHERE id = $1 AND estado IN ('pendiente', 'preparado')`,
        [pago.id, estado, evento.declineReason || null],
      );
    }

    const registrado = await db.queryOne<{ id: string }>(
      `INSERT INTO bendo_webhook_eventos (transaction_id, evento, order_status, payload)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (transaction_id) DO NOTHING RETURNING id`,
      [evento.transactionId, evento.evento || "desconocido", evento.orderStatus || null, JSON.stringify(payload)],
    );
    if (!pago) return ok("no_local_payment");
    return ok(registrado ? "processed" : "duplicate");
  } catch (error) {
    console.error("[bendo/webhook]", error instanceof Error ? error.message : "Error");
    return NextResponse.json({ ok: false, message: "error" }, { status: 500 });
  }
}
