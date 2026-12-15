import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/services/sri-api/db";
import { registerApiSchema } from "@/lib/schemas/auth";
import { parseBody } from "@/lib/schemas/parse-body";
import { apiError } from "@/lib/auth-cookies";
import { rateLimit, clientKey } from "@/lib/rate-limit";
import { PLAN_UNICO, planAti } from "@/lib/plan-unico";
import { appBaseUrl, sendTemplatedEmail } from "@/services/email/templates";

export async function POST(req: Request) {
  const limited = rateLimit(clientKey(req, "register"), { limit: 10, windowMs: 60_000 });
  if (!limited.ok) {
    return apiError("Demasiados intentos. Intenta más tarde.", 429, { retryAfter: limited.retryAfterSec });
  }

  const parsed = await parseBody(req, registerApiSchema);
  if ("error" in parsed) return parsed.error;
  const { password, tenantId: empresaExistente, nombre, razonSocial, ruc, telefono, ciudad, periodo, modalidad } = parsed.data;
  const compra = modalidad === "compra";
  if (empresaExistente) return apiError("El administrador de la empresa debe gestionar el acceso.", 403);
  const plan = planAti(parsed.data.planCodigo);
  if (!plan) return apiError("Selecciona uno de los planes ATI publicados.", 400);

  const email = parsed.data.email.toLowerCase();
  const empresa = razonSocial || email.split("@")[0];
  const tenantId = randomUUID();
  const cuentaId = randomUUID();
  const usuarioId = randomUUID();

  try {
    if (await db.queryOne("SELECT id FROM usuarios WHERE LOWER(email) = $1", [email])) {
      return apiError("Ya existe una cuenta con este correo.", 409);
    }
    const passwordHash = await bcrypt.hash(password, 12);
    // La compra queda pendiente hasta aprobar el pago; la prueba da acceso inmediato.
    const trialEndsAt = compra ? null : new Date(Date.now() + PLAN_UNICO.pruebaDias * 86_400_000);
    const estado = compra ? "pendiente" : "activo";
    const origen = compra ? "compra" : "prueba";
    await db.transaction(async (client) => {
      await client.query(
        `INSERT INTO cuentas (id, nombre, plan_codigo, plan_periodo, plan_estado, plan_origen, plan_vigente_hasta, telefono, ciudad)
         VALUES ($1, $2, $3, $4, $8, $9, $5, $6, $7)`,
        [cuentaId, empresa, plan.codigo, periodo, trialEndsAt, telefono || null, ciudad || null, estado, origen],
      );
      await client.query(
        `INSERT INTO tenants (id, cuenta_id, nombre, ruc, plan_codigo, plan_periodo, plan_estado, plan_origen, plan_vigente_hasta, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $8, $9, $7, NOW())`,
        [tenantId, cuentaId, empresa, ruc || null, plan.codigo, periodo, trialEndsAt, estado, origen],
      );
      await client.query(
        `INSERT INTO usuarios (id, email, password_hash, nombre, rol, tenant_id, activo, updated_at)
         VALUES ($1, $2, $3, $4, 'ADMIN', $5, true, NOW())`,
        [usuarioId, email, passwordHash, nombre || null, tenantId],
      );
      await client.query(
        "INSERT INTO tenant_usuarios (tenant_id, usuario_id, rol) VALUES ($1, $2, 'ADMIN')",
        [tenantId, usuarioId],
      );
      await client.query("UPDATE cuentas SET owner_usuario_id = $1 WHERE id = $2", [usuarioId, cuentaId]);
    });

    const saludo = nombre || email.split("@")[0];
    void (compra
      ? sendTemplatedEmail({
        codigo: "bienvenida",
        to: email,
        vars: {
          nombre: saludo, email, empresa, plan_nombre: plan.nombre, periodo,
          link_pago: `${appBaseUrl()}/suscripcion`, app_nombre: "EXA ATI",
        },
      })
      : sendTemplatedEmail({
        codigo: "bienvenida_prueba",
        to: email,
        vars: { nombre: saludo, empresa, dias: String(PLAN_UNICO.pruebaDias), link_panel: `${appBaseUrl()}/panel` },
      })).catch(() => undefined);

    return NextResponse.json({
      success: true,
      data: {
        id: usuarioId, email, rol: "ADMIN", tenantId, cuentaId, planCodigo: plan.codigo,
        periodo, modalidad, requierePago: compra, trialEndsAt: trialEndsAt?.toISOString() ?? null,
      },
    }, { status: 201 });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      return apiError("Ya existe una cuenta con esos datos.", 409);
    }
    console.error("[register] No se pudo crear la cuenta", error instanceof Error ? error.name : "Error");
    return apiError("No se pudo crear la cuenta. Intenta de nuevo.", 500);
  }
}
