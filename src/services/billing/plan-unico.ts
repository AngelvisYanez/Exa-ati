import { randomBytes, randomUUID } from "node:crypto";
import { db } from "@/services/sri-api/db";
import { PLAN_UNICO, CODIGOS_SUSCRIPCION_ATI, desglosePlanUnico, esSuscripcionAti, planAti } from "@/lib/plan-unico";
import { getPayphoneConfig, preparePayphonePayment, type PayphonePeriodo } from "./payphone";
import { bendoLinkConfirmsPaid, bendoLinkTotalCents, createBendoPaymentLink, getBendoConfig, getBendoPaymentLink } from "./bendo";

function publicAppUrl(metodo: "bendo" | "payphone") {
  const url = metodo === "bendo"
    ? (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "")
    : (process.env.PAYPHONE_APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "");
  return url.trim().replace(/\/+$/, "");
}

export async function cuentaDeSuscripcion(tenantId: string) {
  return db.queryOne<{
    id: string; codigo: string; periodo: PayphonePeriodo; propietario: string | null;
    origen: string | null; vence: string | Date | null; estado: string;
  }>(
    `SELECT c.id, c.plan_codigo AS codigo, c.plan_periodo AS periodo, c.owner_usuario_id AS propietario,
            c.plan_origen AS origen, c.plan_vigente_hasta AS vence, c.plan_estado AS estado
     FROM cuentas c JOIN tenants t ON t.cuenta_id = c.id WHERE t.id = $1 AND t.activo AND c.activo`,
    [tenantId],
  );
}

export function vigenciaPlanUnico(periodo: PayphonePeriodo, vigencia: string | Date | null, now = new Date()) {
  const fecha = vigencia && new Date(vigencia) > now ? new Date(vigencia) : new Date(now);
  const dia = fecha.getUTCDate();
  fecha.setUTCDate(1);
  fecha.setUTCMonth(fecha.getUTCMonth() + (periodo === "anual" ? 12 : 1));
  const ultimoDia = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, 0)).getUTCDate();
  fecha.setUTCDate(Math.min(dia, ultimoDia));
  return fecha;
}

export async function iniciarPagoPlanUnico(input: {
  cuentaId: string; usuarioId: string; planCodigo: string; periodo: PayphonePeriodo; empresaId?: string;
  referenciaBancaria?: string;
  /** Canal de cobro. Sin valor: transferencia si hay referencia, si no PayPhone. */
  metodo?: "payphone" | "bendo" | "transferencia";
}) {
  const plan = planAti(input.planCodigo) ?? PLAN_UNICO;
  if (plan.codigo !== input.planCodigo) throw new Error("Plan no disponible.");
  const adicional = Boolean(input.empresaId);
  const periodo = adicional ? "mensual" : input.periodo;
  const base = adicional ? PLAN_UNICO.rucCentavos
    : periodo === "anual" ? plan.anualCentavos : plan.mensualCentavos;
  const importe = desglosePlanUnico(base);
  const config = getPayphoneConfig();
  const transferencia = Boolean(input.referenciaBancaria);
  const bendo = !transferencia && input.metodo === "bendo";
  if (input.metodo === "transferencia" && !transferencia) throw new Error("Ingresa la referencia bancaria.");
  const bendoConfig = bendo ? getBendoConfig() : null;
  if (bendo && !bendoConfig) throw new Error("El pago con tarjeta BENDO no está disponible.");
  if (!transferencia && !bendo && !config?.appUrl) throw new Error("El pago con tarjeta no está disponible.");
  const metodoCodigo = transferencia ? "TRANSFERENCIA" : bendo ? "BENDO" : "PAYPHONE";
  const pagoId = randomUUID();
  const clientTransactionId = randomBytes(12).toString("base64url").slice(0, 15);
  const reference = adicional ? "EXA ATI · RUC adicional" : `${plan.nombre} · Suscripción ${periodo}`;

  await db.transaction(async (client) => {
    const cuenta = (await client.query(
      `SELECT owner_usuario_id, plan_origen, plan_estado, plan_vigente_hasta
       FROM cuentas WHERE id = $1 AND plan_codigo = $2 AND activo FOR UPDATE`,
      [input.cuentaId, plan.codigo],
    )).rows[0];
    if (cuenta?.owner_usuario_id !== input.usuarioId) throw new Error("Acceso denegado a la suscripción.");
    if (cuenta.plan_origen === "prueba" && cuenta.plan_vigente_hasta && new Date(cuenta.plan_vigente_hasta) > new Date()) {
      throw new Error("Puedes pagar al terminar tu prueba gratis.");
    }
    if (adicional && (cuenta.plan_origen === "prueba" || cuenta.plan_estado !== "activo" ||
      !cuenta.plan_vigente_hasta || new Date(cuenta.plan_vigente_hasta) <= new Date())) {
      throw new Error("Activa el plan base para pagar un RUC adicional.");
    }
    const empresa = (await client.query(
      `SELECT id FROM tenants WHERE cuenta_id = $1 AND activo AND ruc_adicional = $2
       AND ($3::uuid IS NULL OR id = $3) ORDER BY created_at, id LIMIT 1`,
      [input.cuentaId, adicional, input.empresaId ?? null],
    )).rows[0];
    if (!empresa) throw new Error("Empresa no encontrada en la cuenta.");
    if (transferencia) {
      const banco = (await client.query("SELECT 1 FROM cuentas_bancarias_suscripcion WHERE activo LIMIT 1")).rows[0];
      if (!banco) throw new Error("La transferencia bancaria no está disponible.");
    }
    await client.query(
      `INSERT INTO pagos_suscripcion
       (id, tenant_id, cuenta_id, usuario_id, plan_codigo, periodo, monto_centavos, moneda, estado,
        metodo_pago_codigo, client_transaction_id, reference, ruc_adicional, referencia_bancaria)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'USD', 'pendiente', $8, $9, $10, $11, $12)`,
      [pagoId, empresa.id, input.cuentaId, input.usuarioId, plan.codigo, periodo,
        importe.amount, metodoCodigo, clientTransactionId, reference,
        adicional, input.referenciaBancaria ?? null],
    );
  });

  if (transferencia) return { pagoId, amountCents: importe.amount };
  if (bendo) {
    try {
      const link = await createBendoPaymentLink({
        pagoId,
        appUrl: publicAppUrl("bendo"),
        subtotalCentavos: importe.amountWithTax,
        ivaCentavos: importe.tax,
        descripcion: reference,
      }, bendoConfig);
      await db.query(
        `UPDATE pagos_suscripcion SET estado = 'preparado', bendo_payment_link_id = $2,
         pay_with_card_url = $3, updated_at = NOW() WHERE id = $1 AND estado = 'pendiente'`,
        [pagoId, link.paymentLinkId, link.checkoutUrl],
      );
      return { pagoId, amountCents: importe.amount, paymentUrl: link.checkoutUrl };
    } catch (error) {
      await db.query("UPDATE pagos_suscripcion SET estado = 'fallido', updated_at = NOW() WHERE id = $1 AND estado = 'pendiente'", [pagoId]);
      throw error;
    }
  }
  if (!config) return { pagoId, amountCents: importe.amount };
  try {
    const pago = await preparePayphonePayment({
      ...importe, amountCents: importe.amount, clientTransactionId, reference,
      responseUrl: `${config.appUrl}/api/billing/payphone/callback`,
      cancellationUrl: `${config.appUrl}/suscripcion?resultado=cancelado`,
    });
    await db.query(
      `UPDATE pagos_suscripcion SET estado = 'preparado', payphone_payment_id = $2,
       pay_with_card_url = $3, updated_at = NOW() WHERE id = $1 AND estado = 'pendiente'`,
      [pagoId, pago.paymentId, pago.payWithCard],
    );
    return { pagoId, amountCents: importe.amount, paymentUrl: pago.payWithCard };
  } catch (error) {
    await db.query("UPDATE pagos_suscripcion SET estado = 'fallido' WHERE id = $1 AND estado = 'pendiente'", [pagoId]);
    throw error;
  }
}

export async function aprobarPagoPlanUnico(
  id: string,
  confirmacion: { metodo: "PAYPHONE"; transaccion: number; autorizacion?: string }
    | { metodo: "BENDO"; transaccion?: string; autorizacion?: string }
    | { metodo: "TRANSFERENCIA"; revisor: string; importe: number },
) {
  return db.transaction(async (client) => {
    const pago = (await client.query(
      `SELECT cuenta_id, tenant_id, plan_codigo, periodo, estado, monto_centavos, metodo_pago_codigo, ruc_adicional
       FROM pagos_suscripcion WHERE id = $1 AND plan_codigo = ANY($2::text[]) FOR UPDATE`,
      [id, CODIGOS_SUSCRIPCION_ATI],
    )).rows[0];
    if (!pago || pago.metodo_pago_codigo !== confirmacion.metodo) throw new Error("Pago no encontrado.");
    const resultado = { estado: "aprobado" as const, planCodigo: pago.plan_codigo as string, periodo: pago.periodo as PayphonePeriodo, pagoId: id };
    if (pago.estado === "aprobado") return { ...resultado, message: "Pago ya confirmado" };
    if (!["pendiente", "preparado"].includes(pago.estado)) throw new Error("El pago ya no está pendiente.");
    if (confirmacion.metodo === "TRANSFERENCIA" && confirmacion.importe !== Number(pago.monto_centavos)) {
      throw new Error("El importe verificado no coincide con el importe del pago.");
    }

    const cuenta = (await client.query(
      "SELECT plan_codigo, plan_vigente_hasta, plan_origen FROM cuentas WHERE id = $1 FOR UPDATE",
      [pago.cuenta_id],
    )).rows[0];
    if (!esSuscripcionAti(cuenta?.plan_codigo) || cuenta.plan_codigo !== pago.plan_codigo) {
      throw new Error("El plan de la cuenta ya no coincide con el pago.");
    }

    if (pago.ruc_adicional) {
      const empresa = (await client.query(
        "SELECT ruc_adicional_hasta FROM tenants WHERE id = $1 AND cuenta_id = $2 AND ruc_adicional FOR UPDATE",
        [pago.tenant_id, pago.cuenta_id],
      )).rows[0];
      if (!empresa) throw new Error("RUC adicional no encontrado.");
      await client.query("UPDATE tenants SET ruc_adicional_hasta = $2, updated_at = NOW() WHERE id = $1",
        [pago.tenant_id, vigenciaPlanUnico("mensual", empresa.ruc_adicional_hasta)]);
    } else {
      const hasta = vigenciaPlanUnico(pago.periodo, cuenta.plan_origen === "prueba" ? null : cuenta.plan_vigente_hasta);
      await client.query(
        `UPDATE cuentas SET plan_periodo = $2, plan_vigente_hasta = $3, plan_estado = 'activo',
         plan_origen = $4, ultimo_pago_id = $5, updated_at = NOW() WHERE id = $1`,
        [pago.cuenta_id, pago.periodo, hasta, confirmacion.metodo.toLowerCase(), id],
      );
      await client.query(
        `UPDATE tenants SET plan_periodo = $2, plan_vigente_hasta = $3, plan_estado = 'activo',
         plan_origen = $4, updated_at = NOW() WHERE cuenta_id = $1`,
        [pago.cuenta_id, pago.periodo, hasta, confirmacion.metodo.toLowerCase()],
      );
    }
    await client.query(
      `UPDATE pagos_suscripcion SET estado = 'aprobado', confirmed_at = NOW(), updated_at = NOW(),
       payphone_tx_id = $2, authorization_code = $3, revisado_por = $4,
       bendo_transaction_id = COALESCE($5, bendo_transaction_id) WHERE id = $1`,
      [id, confirmacion.metodo === "PAYPHONE" ? confirmacion.transaccion : null,
        confirmacion.metodo === "TRANSFERENCIA" ? null : confirmacion.autorizacion || null,
        confirmacion.metodo === "TRANSFERENCIA" ? confirmacion.revisor : null,
        confirmacion.metodo === "BENDO" ? confirmacion.transaccion || null : null],
    );
    return { ...resultado, message: pago.ruc_adicional ? "RUC adicional activado" : "Suscripción activada" };
  });
}

/**
 * Verifica un pago BENDO consultando su link y lo aprueba si Geopagos lo confirma.
 * Lo usan el webhook y la consulta de estado (respaldo si el webhook no llega).
 */
export async function verificarPagoBendo(pagoId: string, datos: { transaccion?: string; autorizacion?: string } = {}) {
  const pago = await db.queryOne<{ estado: string; bendo_payment_link_id: string | null; monto_centavos: number | string }>(
    `SELECT estado, bendo_payment_link_id, monto_centavos FROM pagos_suscripcion
     WHERE id = $1 AND metodo_pago_codigo = 'BENDO'`,
    [pagoId],
  );
  if (!pago) throw new Error("Pago no encontrado.");
  if (pago.estado === "aprobado" || !["pendiente", "preparado"].includes(pago.estado) || !pago.bendo_payment_link_id) {
    return { estado: pago.estado };
  }
  const link = await getBendoPaymentLink(pago.bendo_payment_link_id);
  const confirmacion = bendoLinkConfirmsPaid(link);
  if (!confirmacion.pagado) return { estado: pago.estado };
  const totalCents = bendoLinkTotalCents(link);
  const expectedCents = Number(pago.monto_centavos);
  if (totalCents !== null && totalCents !== expectedCents) {
    await db.query(
      `UPDATE pagos_suscripcion
       SET estado = 'en_revision',
           bendo_transaction_id = COALESCE($2, bendo_transaction_id),
           decline_reason = $3,
           updated_at = NOW()
       WHERE id = $1 AND estado IN ('pendiente', 'preparado')`,
      [
        pagoId,
        datos.transaccion || confirmacion.transactionId || null,
        `Importe recibido (${(totalCents / 100).toFixed(2)}) distinto al esperado (${(expectedCents / 100).toFixed(2)})`,
      ],
    );
    return { estado: "en_revision" as const };
  }
  const resultado = await aprobarPagoPlanUnico(pagoId, {
    metodo: "BENDO",
    transaccion: datos.transaccion || confirmacion.transactionId || undefined,
    autorizacion: datos.autorizacion || confirmacion.authorizationCode || undefined,
  });
  return { estado: resultado.estado };
}
