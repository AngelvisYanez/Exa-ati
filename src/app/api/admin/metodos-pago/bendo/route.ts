import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAuth } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import { BENDO_CODIGO, bendoFromEnv, maskBendoConfig, mergeBendoConfig, parseStoredConfig } from "@/services/billing/bendo";

/** Configuración BENDO (solo SUPERADMIN). Nunca devuelve clientSecret ni webhookSecret. */
const body = z.object({
  activo: z.boolean(),
  sandbox: z.boolean(),
  clientId: z.string().trim().max(200),
  clientSecret: z.string().trim().max(500).optional(),
  pointOfSale: z.string().trim().max(120).optional(),
  checkoutBaseUrl: z.union([z.literal(""), z.string().trim().url().startsWith("https://").max(500)]).optional(),
});

async function superadmin(req: Request) {
  const user = await verifyAuth(req).catch(() => null);
  return user?.rol === "SUPERADMIN" ? user : null;
}

async function load() {
  return db.queryOne<{ activo: boolean; es_sandbox: boolean; config: unknown; validado_at: string | null }>(
    "SELECT activo, es_sandbox, config, validado_at FROM metodos_pago WHERE codigo = $1",
    [BENDO_CODIGO],
  );
}

export async function GET(req: Request) {
  if (!(await superadmin(req))) return NextResponse.json({ message: "Acceso denegado." }, { status: 403 });
  const row = await load();
  if (!row) return NextResponse.json({ message: "Aplica la migración 024 para crear el método BENDO." }, { status: 404 });
  return NextResponse.json({
    data: {
      activo: row.activo,
      sandbox: row.es_sandbox,
      validadoAt: row.validado_at,
      config: maskBendoConfig(row.config),
      // Sin credenciales guardadas, BENDO usa las variables de entorno del servidor.
      entorno: !parseStoredConfig(row.config).clientSecret && bendoFromEnv() !== null,
    },
  });
}

export async function PUT(req: Request) {
  if (!(await superadmin(req))) return NextResponse.json({ message: "Acceso denegado." }, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: "Datos de BENDO inválidos." }, { status: 400 });
  const row = await load();
  if (!row) return NextResponse.json({ message: "Aplica la migración 024 para crear el método BENDO." }, { status: 404 });
  const { activo, sandbox, ...incoming } = parsed.data;
  const config = mergeBendoConfig(row.config, incoming);
  if (activo && (!config.clientId || !config.clientSecret)) {
    return NextResponse.json({ message: "Ingresa Client ID y Client Secret para activar BENDO." }, { status: 400 });
  }
  if (activo && !sandbox && !config.checkoutBaseUrl) {
    return NextResponse.json({ message: "En producción indica la URL de checkout de BENDO." }, { status: 400 });
  }
  await db.query(
    `UPDATE metodos_pago SET activo = $2, es_sandbox = $3, config = $4::jsonb, validado_at = NULL,
     uso_suscripcion = TRUE, updated_at = NOW() WHERE codigo = $1`,
    [BENDO_CODIGO, activo, sandbox, JSON.stringify(config)],
  );
  return NextResponse.json({ success: true });
}
