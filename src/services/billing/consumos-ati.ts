import { db } from "@/services/sri-api/db";
import { getPlanCodigoForTenant } from "@/services/sri-api/membership";
import { planAti } from "@/lib/plan-unico";

type Concepto = "emision" | "whatsapp";

export class CupoAtiAgotado extends Error {
  constructor(limite: number, concepto: Concepto) {
    super(concepto === "emision"
      ? `Alcanzaste el cupo mensual de ${limite} documentos emitidos de tu plan.`
      : limite === 0 ? "Tu plan no incluye notificaciones por WhatsApp."
        : `Alcanzaste el cupo mensual de ${limite} notificaciones por WhatsApp.`);
  }
}

/** Tope diario de WhatsApp: el del plan (por cuenta) o el que fijó la empresa. Se reanuda al día siguiente. */
export class LimiteDiarioAlcanzado extends CupoAtiAgotado {
  constructor(readonly limite: number, readonly origen: "plan" | "empresa") {
    super(limite, "whatsapp");
    this.message = origen === "plan"
      ? `Llegaste al límite de ${limite} notificaciones por WhatsApp al día de tu plan. Se reanudan mañana.`
      : `Llegaste al límite de ${limite} notificaciones por WhatsApp al día que fijaste para esta empresa. Se reanudan mañana.`;
  }
}

/** Para WhatsApp: empresa que envía y su límite diario propio (null = el del plan). */
export type DiarioWhatsApp = { emisorId: string; limite: number | null };

export async function reservarConsumoAti(tenantId: string | null, concepto: Concepto, clave: string, codigo?: string, diario?: DiarioWhatsApp) {
  if (!tenantId || !planAti(codigo ?? await getPlanCodigoForTenant(tenantId))) return null;
  return db.transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT c.id, c.plan_codigo,
              date_trunc('month', NOW() AT TIME ZONE 'America/Guayaquil')::date::text AS mes,
              (NOW() AT TIME ZONE 'America/Guayaquil')::date::text AS dia
       FROM cuentas c JOIN tenants t ON t.cuenta_id = c.id
       WHERE t.id = $1 AND c.activo AND t.activo FOR UPDATE OF c`,
      [tenantId],
    );
    const cuenta = rows[0] as { id: string; plan_codigo: string; mes: string; dia: string } | undefined;
    if (!cuenta) throw new Error("No se pudo verificar el cupo de la cuenta ATI.");
    const plan = planAti(cuenta.plan_codigo);
    if (!plan) return null;
    const limite = concepto === "emision" ? plan.documentos : plan.whatsapp;
    if (limite === 0) throw new CupoAtiAgotado(limite, concepto);

    const previo = await client.query(
      "SELECT 1 FROM cuenta_consumos_ati WHERE cuenta_id = $1 AND concepto = $2 AND clave = $3",
      [cuenta.id, concepto, clave],
    );
    if (previo.rows.length) return null;
    const usado = await client.query(
      "SELECT COUNT(*) AS total FROM cuenta_consumos_ati WHERE cuenta_id = $1 AND concepto = $2 AND mes = $3::date",
      [cuenta.id, concepto, cuenta.mes],
    );
    if (Number(usado.rows[0].total) >= limite) throw new CupoAtiAgotado(limite, concepto);
    if (concepto === "whatsapp") {
      // El bloqueo de la cuenta (FOR UPDATE) serializa estos conteos: dos envíos simultáneos no superan el tope.
      const hoy = await client.query(
        `SELECT COUNT(*) AS cuenta, COUNT(*) FILTER (WHERE emisor_id = $4::uuid) AS empresa
         FROM cuenta_consumos_ati WHERE cuenta_id = $1 AND concepto = $2 AND dia = $3::date`,
        [cuenta.id, concepto, cuenta.dia, diario?.emisorId ?? null],
      );
      if (Number(hoy.rows[0].cuenta) >= plan.whatsappDiario) throw new LimiteDiarioAlcanzado(plan.whatsappDiario, "plan");
      const propio = diario?.limite;
      if (propio != null && Number(hoy.rows[0].empresa) >= propio) throw new LimiteDiarioAlcanzado(propio, "empresa");
    }
    await client.query(
      "INSERT INTO cuenta_consumos_ati (cuenta_id, concepto, clave, mes, dia, emisor_id) VALUES ($1, $2, $3, $4::date, $5::date, $6)",
      [cuenta.id, concepto, clave, cuenta.mes, cuenta.dia, concepto === "whatsapp" ? diario?.emisorId ?? null : null],
    );
    return cuenta.id;
  });
}

export async function liberarNotificacionAti(cuentaId: string, clave: string) {
  await db.query("DELETE FROM cuenta_consumos_ati WHERE cuenta_id = $1 AND concepto = 'whatsapp' AND clave = $2",
    [cuentaId, clave]);
}

/** Notificaciones por WhatsApp usadas: hoy por la empresa, hoy por la cuenta y en el mes por la cuenta. */
export async function usoWhatsappAti(tenantId: string, emisorId: string) {
  const fila = await db.queryOne<{ empresa_hoy: number | string; cuenta_hoy: number | string; cuenta_mes: number | string }>(
    `SELECT COUNT(*) FILTER (WHERE k.dia = (NOW() AT TIME ZONE 'America/Guayaquil')::date AND k.emisor_id = $2::uuid) AS empresa_hoy,
            COUNT(*) FILTER (WHERE k.dia = (NOW() AT TIME ZONE 'America/Guayaquil')::date) AS cuenta_hoy,
            COUNT(*) FILTER (WHERE k.mes = date_trunc('month', NOW() AT TIME ZONE 'America/Guayaquil')::date) AS cuenta_mes
     FROM tenants t JOIN cuenta_consumos_ati k ON k.cuenta_id = t.cuenta_id AND k.concepto = 'whatsapp'
     WHERE t.id = $1`,
    [tenantId, emisorId],
  );
  return {
    empresaHoy: Number(fila?.empresa_hoy ?? 0),
    cuentaHoy: Number(fila?.cuenta_hoy ?? 0),
    cuentaMes: Number(fila?.cuenta_mes ?? 0),
  };
}
