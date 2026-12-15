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

export async function reservarConsumoAti(tenantId: string | null, concepto: Concepto, clave: string, codigo?: string) {
  if (!tenantId || !planAti(codigo ?? await getPlanCodigoForTenant(tenantId))) return null;
  return db.transaction(async (client) => {
    const { rows } = await client.query(
      `SELECT c.id, c.plan_codigo,
              date_trunc('month', NOW() AT TIME ZONE 'America/Guayaquil')::date::text AS mes
       FROM cuentas c JOIN tenants t ON t.cuenta_id = c.id
       WHERE t.id = $1 AND c.activo AND t.activo FOR UPDATE OF c`,
      [tenantId],
    );
    const cuenta = rows[0] as { id: string; plan_codigo: string; mes: string } | undefined;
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
    await client.query(
      "INSERT INTO cuenta_consumos_ati (cuenta_id, concepto, clave, mes) VALUES ($1, $2, $3, $4::date)",
      [cuenta.id, concepto, clave, cuenta.mes],
    );
    return cuenta.id;
  });
}

export async function liberarNotificacionAti(cuentaId: string, clave: string) {
  await db.query("DELETE FROM cuenta_consumos_ati WHERE cuenta_id = $1 AND concepto = 'whatsapp' AND clave = $2",
    [cuentaId, clave]);
}
