/**
 * Link para pagar el plan de EXA ATI con BENDO sin iniciar sesión.
 *
 * El link va firmado y atado a la vigencia de la cuenta: cuando el plan se renueva, deja de cobrar.
 * Solo permite pagar el plan de esa cuenta; no da acceso a nada más.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { desglosePlanUnico, esSuscripcionAti, planAti, precioUsd, PLAN_UNICO } from "@/lib/plan-unico";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "@/services/sri-api/db";
import { getBendoConfig } from "./bendo";
import type { PayphonePeriodo } from "./payphone";
import { iniciarPagoPlanUnico, verificarPagoBendo } from "./plan-unico";

/** Lo que la página espera a BENDO antes de mostrar lo que ya se sabe. */
const ESPERA_MS = 6_000;

type Cuenta = {
  id: string; nombre: string; codigo: string; periodo: PayphonePeriodo; origen: string | null;
  vence: string | Date | null; propietario: string | null; activo: boolean;
};
type Pago = { id: string; estado: string; url: string | null; plan_codigo: string; periodo: string; monto_centavos: number | string; reutilizable: boolean };

export class RenovacionError extends Error {
  constructor(message: string, readonly motivo: "espera" | "error" = "error") {
    super(message);
  }
}

const segundos = (fecha: string | Date) => Math.floor(new Date(fecha).getTime() / 1000);
const firmar = (secreto: string, cuentaId: string, vence: number) => createHmac("sha256", secreto).update(`renovacion:${cuentaId}:${vence}`).digest("hex");

/** `null` si BENDO o la dirección pública HTTPS no están configurados. */
export function linkRenovacion(cuentaId: string, vence: string | Date): string | null {
  const config = getBendoConfig();
  const base = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (!config || !base.startsWith("https://")) return null;
  const hasta = segundos(vence);
  return `${base}/renovar/${cuentaId}_${hasta}_${firmar(config.webhookSecret, cuentaId, hasta)}`;
}

function leerToken(token: string): { cuentaId: string; vence: number } | null {
  const partes = /^([0-9a-f-]{36})_(\d{9,11})_([0-9a-f]{64})$/.exec(token);
  const config = getBendoConfig();
  if (!partes || !config) return null;
  const esperada = Buffer.from(firmar(config.webhookSecret, partes[1], Number(partes[2])));
  return timingSafeEqual(esperada, Buffer.from(partes[3])) ? { cuentaId: partes[1], vence: Number(partes[2]) } : null;
}

const buscarCuenta = (id: string) => db.queryOne<Cuenta>(
  `SELECT id, nombre, plan_codigo AS codigo, plan_periodo AS periodo, plan_origen AS origen, plan_vigente_hasta AS vence, owner_usuario_id AS propietario, activo
   FROM cuentas WHERE id = $1`, [id]);

/**
 * Pagos BENDO del plan: los abiertos recientes y los que siguen en revisión, salvo que después se aprobara otro.
 * El checkout vale 24 horas; se deja de ofrecer una antes.
 */
const buscarPagos = (cuentaId: string) => db.queryAll<Pago>(
  `SELECT id, estado, pay_with_card_url AS url, plan_codigo, periodo, monto_centavos, created_at > NOW() - INTERVAL '23 hours' AS reutilizable
   FROM pagos_suscripcion p
   WHERE cuenta_id = $1 AND metodo_pago_codigo = 'BENDO' AND NOT ruc_adicional
     AND ((estado = 'preparado' AND created_at > NOW() - INTERVAL '3 days')
       OR (estado = 'en_revision' AND NOT EXISTS (SELECT 1 FROM pagos_suscripcion a
         WHERE a.cuenta_id = p.cuenta_id AND a.estado = 'aprobado' AND NOT a.ruc_adicional AND a.confirmed_at > p.created_at)))
   ORDER BY created_at DESC LIMIT 5`, [cuentaId]);

/** Pregunta a BENDO por los pagos abiertos, por si el aviso no llegó. */
async function revisarPagos(cuentaId: string) {
  const abiertos = (await buscarPagos(cuentaId)).filter(({ estado }) => estado === "preparado");
  if (!abiertos.length) return;
  let reloj: NodeJS.Timeout | undefined;
  await Promise.race([
    Promise.all(abiertos.map(({ id }) => verificarPagoBendo(id).catch((error: unknown) => {
      console.error("[renovación] verificar", id, error instanceof Error ? error.message : error);
    }))),
    new Promise<void>((listo) => { reloj = setTimeout(listo, ESPERA_MS); }),
  ]);
  clearTimeout(reloj);
}

export type EstadoRenovacion = "DISPONIBLE" | "ABIERTO" | "RENOVADO" | "EN_REVISION" | "EN_PRUEBA" | "NO_DISPONIBLE";
export type Renovacion = { cuenta: string; plan: string; periodo: PayphonePeriodo; /** Centavos, con IVA. */ total: number; vence: string; estado: EstadoRenovacion; pruebas: boolean };

function importe(cuenta: Cuenta) {
  const plan = planAti(cuenta.codigo) ?? PLAN_UNICO;
  return { plan, total: desglosePlanUnico(cuenta.periodo === "anual" ? plan.anualCentavos : plan.mensualCentavos).amount };
}

async function cargar(token: string, revisar: boolean) {
  const datos = leerToken(token);
  if (!datos) return null;
  if (revisar && rateLimit(`renovar-ver:${datos.cuentaId}`, { limit: 10, windowMs: 60_000 }).ok) await revisarPagos(datos.cuentaId);
  const cuenta = await buscarCuenta(datos.cuentaId);
  if (!cuenta?.vence || !esSuscripcionAti(cuenta.codigo)) return null;
  const { plan, total } = importe(cuenta);
  const pagos = await buscarPagos(cuenta.id);
  const abierto = pagos.find((p) => p.estado === "preparado" && p.reutilizable && p.url && p.plan_codigo === cuenta.codigo && p.periodo === cuenta.periodo && Number(p.monto_centavos) === total);
  const hasta = segundos(cuenta.vence);
  const estado: EstadoRenovacion = hasta > datos.vence && new Date(cuenta.vence) > new Date() ? "RENOVADO"
    : hasta !== datos.vence || !cuenta.activo || !cuenta.propietario ? "NO_DISPONIBLE"
    : pagos.some((p) => p.estado === "en_revision") ? "EN_REVISION"
    : cuenta.origen === "prueba" && new Date(cuenta.vence) > new Date() ? "EN_PRUEBA"
    : abierto ? "ABIERTO" : "DISPONIBLE";
  return { cuenta, plan, total, abierto, estado };
}

export async function verRenovacion(token: string): Promise<Renovacion | null> {
  const r = await cargar(token, true);
  return r && {
    cuenta: r.cuenta.nombre, plan: r.plan.nombre, periodo: r.cuenta.periodo, total: r.total,
    vence: new Date(r.cuenta.vence!).toISOString(), estado: r.estado, pruebas: getBendoConfig()!.isSandbox,
  };
}

/** Abre el pago en BENDO, o el mismo si ya había uno. Devuelve su dirección. */
export async function pagarRenovacion(token: string): Promise<string> {
  const r = await cargar(token, true);
  if (r?.estado === "ABIERTO") return r.abierto!.url!;
  if (r?.estado !== "DISPONIBLE") throw new RenovacionError("Este link ya no está disponible.");
  // Un segundo clic mientras BENDO responde no abre otro pago.
  // Si BENDO falla, el pago pasa a «fallido» y se puede reintentar enseguida.
  const abriendo = await db.queryOne(
    `SELECT 1 AS si FROM pagos_suscripcion WHERE cuenta_id = $1 AND metodo_pago_codigo = 'BENDO' AND NOT ruc_adicional
     AND estado = 'pendiente' AND created_at > NOW() - INTERVAL '70 seconds' LIMIT 1`, [r.cuenta.id]);
  if (abriendo || !rateLimit(`renovar-crear:${r.cuenta.id}`, { limit: 1, windowMs: 3_000 }).ok) throw new RenovacionError("El pago se está abriendo.", "espera");
  const { paymentUrl } = await iniciarPagoPlanUnico({
    cuentaId: r.cuenta.id, usuarioId: r.cuenta.propietario!, planCodigo: r.cuenta.codigo, periodo: r.cuenta.periodo, metodo: "bendo",
  });
  if (!paymentUrl) throw new Error("BENDO no devolvió la dirección de pago.");
  return paymentUrl;
}

/** Envía el link al propietario una sola vez por aviso. `delivered_at` marca el envío; si falla, se puede reintentar. */
export async function enviarLinkRenovacion(input: { cuentaId: string; tenantId: string; dedupeKey: string; titulo: string }): Promise<boolean> {
  const cuenta = await buscarCuenta(input.cuentaId);
  const link = cuenta?.vence && cuenta.propietario && linkRenovacion(cuenta.id, cuenta.vence);
  if (!link) return false;
  const usuario = await db.queryOne<{ email: string }>("SELECT email FROM usuarios WHERE id = $1", [cuenta.propietario]);
  if (!usuario?.email) return false;
  const aviso = [input.tenantId, input.dedupeKey];
  const reservado = await db.query("UPDATE notificaciones SET delivered_at = NOW() WHERE tenant_id = $1 AND dedupe_key = $2 AND delivered_at IS NULL RETURNING id", aviso);
  if (!reservado.rows.length) return false;

  const { plan, total } = importe(cuenta);
  const { sendTemplatedEmail } = await import("@/services/email/templates");
  const fecha = new Date(cuenta.vence!).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil", day: "numeric", month: "long", year: "numeric" });
  const { sent, skipped } = await sendTemplatedEmail({
    codigo: "notificacion_sistema", to: usuario.email,
    vars: {
      titulo: input.titulo,
      cuerpo: `${plan.nombre}, pago ${cuenta.periodo}: ${precioUsd(total)} con IVA. ${new Date(cuenta.vence!) > new Date() ? "Vence" : "Venció"} el ${fecha}. Paga con tarjeta, sin iniciar sesión, y tu plan se extiende al confirmarse el pago.`,
      link_accion: link, texto_accion: "Pagar con tarjeta",
    },
  }).catch((error: unknown) => ({ sent: false, skipped: error instanceof Error ? error.message : "Error de correo" }));
  if (!sent) {
    console.warn("[renovación] correo no enviado:", skipped);
    await db.query("UPDATE notificaciones SET delivered_at = NULL WHERE tenant_id = $1 AND dedupe_key = $2", aviso);
  }
  return sent;
}
