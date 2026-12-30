import { NextResponse } from "next/server";
import { db } from "@/services/sri-api/db";
import { getPlanCodigoForTenant } from "@/services/sri-api/membership";
import { syncAndListNotifications } from "@/services/sri-api/notifications-engine";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

const CRON_SECRET = process.env.CRON_SECRET || "";

/**
 * Cron: genera los avisos de las empresas con WhatsApp vinculado y canal encendido, aunque nadie
 * abra la aplicación. Cada aviso se envía una sola vez (clave única) y respeta plan, preferencias y límites.
 */
export async function GET(req: Request) {
  try {
    if (!CRON_SECRET) {
      return NextResponse.json({ error: "CRON_SECRET no configurado en el servidor" }, { status: 503 });
    }
    const secret = (req.headers.get("authorization") || "").replace("Bearer ", "").trim();
    if (secret !== CRON_SECRET) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }

    const emisores = await db.queryAll<any>(
      `SELECT tenant_id, ruc, cert_valido_hasta, certificado_valido_hasta, whatsapp_estado,
              notif_documentos, notif_generacion, notif_email,
              whatsapp_avisos, whatsapp_notif_documentos, whatsapp_notif_generacion
       FROM emisores
       WHERE activo = true AND whatsapp_estado = 'CONECTADO' AND notif_generacion = true AND tenant_id IS NOT NULL`
    );

    let revisadas = 0;
    let fallidas = 0;
    const planes = new Map<string, string>();
    for (const emisor of emisores) {
      try {
        if (!planes.has(emisor.tenant_id)) planes.set(emisor.tenant_id, await getPlanCodigoForTenant(emisor.tenant_id));
        emisor.plan_codigo = planes.get(emisor.tenant_id);
        await syncAndListNotifications(emisor.ruc, emisor.tenant_id, emisor);
        revisadas++;
      } catch (error) {
        // Una empresa con problemas no debe impedir avisar a las demás.
        fallidas++;
        console.error(`[CRON notificaciones] Empresa ${emisor.ruc}:`, error);
      }
    }
    return NextResponse.json({ success: true, revisadas, fallidas });
  } catch (error: unknown) {
    console.error("[CRON notificaciones]", error);
    const message = error instanceof Error ? error.message : "Error interno";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
