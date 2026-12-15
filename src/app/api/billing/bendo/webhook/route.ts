import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/services/sri-api/db";
import { getBendoConfig, parseBendoWebhook } from "@/services/billing/bendo";
import { verificarPagoBendo } from "@/services/billing/plan-unico";

/**
 * Webhook BENDO / Geopagos (webhook_version V4), igual que exacontable:
 * - La URL lleva `pago` (id local) y `secret` (generado al guardar la configuración).
 * - El payload no trae firma: antes de aprobar se consulta GET /api/v4/payments/links/{id}.
 * - 200 cuando el evento quedó procesado o se ignora; otro código hace que Geopagos reintente.
 * - Idempotente: la aprobación no repite y los eventos se registran por transaction_id.
 */
function ok(detail: string) {
  return NextResponse.json({ received: true, detail });
}

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const pagoId = url.searchParams.get("pago") ?? "";
  const secret = url.searchParams.get("secret") ?? "";

  try {
    const cfg = await getBendoConfig({ requireActive: false });
    if (!cfg || !secret || !safeEqual(secret, cfg.webhookSecret)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    let payload: Record<string, unknown>;
    try {
      const json = await req.json();
      if (!json || typeof json !== "object" || Array.isArray(json)) return ok("invalid_json");
      payload = json as Record<string, unknown>;
    } catch {
      return ok("invalid_json");
    }

    const evento = parseBendoWebhook(payload);
    const pago = /^[0-9a-f-]{36}$/i.test(pagoId)
      ? await db.queryOne<{ id: string; estado: string; bendo_payment_link_id: string | null }>(
        `SELECT id, estado, bendo_payment_link_id FROM pagos_suscripcion
         WHERE id = $1 AND metodo_pago_codigo = 'BENDO'`,
        [pagoId],
      )
      : null;
    if (!pago?.bendo_payment_link_id) {
      console.error("[bendo/webhook] pago no encontrado");
      return ok("payment_not_found");
    }

    if (evento.evento === "TransactionCompleted") {
      if (pago.estado !== "aprobado") {
        const resultado = await verificarPagoBendo(pago.id, {
          transaccion: evento.transactionId,
          autorizacion: evento.authorizationCode,
        });
        if (resultado.estado !== "aprobado") {
          // Geopagos reintenta hasta que la API confirme el pago.
          return NextResponse.json({ error: "Pago aún no confirmado" }, { status: 503 });
        }
      }
    } else if (evento.evento === "IntentCancelled") {
      const estado = evento.orderStatus.toUpperCase() === "EXPIRED" ? "expirado" : "cancelado";
      await db.query(
        `UPDATE pagos_suscripcion SET estado = $2, decline_reason = COALESCE($3, decline_reason), updated_at = NOW()
         WHERE id = $1 AND estado IN ('pendiente', 'preparado')`,
        [pago.id, estado, evento.declineReason || null],
      );
    }

    if (evento.transactionId) {
      await db.query(
        `INSERT INTO bendo_webhook_eventos (transaction_id, evento, order_status, payload)
         VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT (transaction_id) DO NOTHING`,
        [evento.transactionId, evento.evento || "desconocido", evento.orderStatus || null, JSON.stringify(payload)],
      );
    }
    return ok("processed");
  } catch (error) {
    console.error("[bendo/webhook]", error instanceof Error ? error.message : "Error");
    return NextResponse.json({ error: "Error al procesar notificación" }, { status: 500 });
  }
}
