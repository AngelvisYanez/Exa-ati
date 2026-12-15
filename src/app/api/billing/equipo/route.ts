import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { esSuscripcionAti } from "@/lib/plan-unico";
import { cuentaDeSuscripcion } from "@/services/billing/plan-unico";
import { requireTenantId, verifyAuth } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import { getBillingStatusForTenant } from "@/services/billing/subscription-lifecycle";
import { isPlanBlocked } from "@/lib/subscription-access";

const miembro = z.object({
  email: z.string().trim().email().max(255).transform((email) => email.toLowerCase()),
  tipo: z.enum(["operacion", "contabilidad"]),
  nombre: z.string().trim().min(2).max(200).optional(),
  password: z.string().min(8).max(128).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    const tenantId = requireTenantId(user);
    const cuenta = await cuentaDeSuscripcion(tenantId);
    if (!cuenta || !esSuscripcionAti(cuenta.codigo) || cuenta.propietario !== user.sub) {
      return NextResponse.json({ message: "Solo el propietario puede gestionar el equipo." }, { status: 403 });
    }
    const billing = await getBillingStatusForTenant(tenantId, true);
    if (!billing || isPlanBlocked(billing.planEstado)) {
      return NextResponse.json({ message: "La empresa debe tener acceso vigente." }, { status: 403 });
    }
    const parsed = miembro.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ message: "Revisa el correo y los datos de acceso." }, { status: 400 });
    const { email, tipo, nombre, password } = parsed.data;
    const rol = tipo === "contabilidad" ? "CONTADOR_EXA_ATI" : "COLABORADOR_EXA_ATI";
    const hash = password ? await bcrypt.hash(password, 12) : null;

    await db.transaction(async (client) => {
      let id = (await client.query(
        "SELECT id FROM usuarios WHERE LOWER(email) = $1 AND activo", [email],
      )).rows[0]?.id as string | undefined;
      if (id === user.sub) throw new Error("El propietario ya tiene acceso a esta empresa.");
      if (!id) {
        if (!hash || !nombre) throw new Error("Para crear un usuario nuevo, indica su nombre y una contraseña.");
        id = randomUUID();
        await client.query(
          `INSERT INTO usuarios (id, email, nombre, password_hash, rol, tenant_id, activo, updated_at)
           VALUES ($1, $2, $3, $4, 'USER', $5, true, NOW())`,
          [id, email, nombre, hash, tenantId],
        );
      }
      await client.query(
        `INSERT INTO tenant_usuarios (tenant_id, usuario_id, rol)
         VALUES ($1, $2, $3)
         ON CONFLICT (tenant_id, usuario_id) DO UPDATE SET rol = EXCLUDED.rol, activo = true, updated_at = NOW()`,
        [tenantId, id, rol],
      );
    });
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    const conflict = error && typeof error === "object" && "code" in error && error.code === "23505";
    return NextResponse.json(
      { message: conflict ? "El correo ya está registrado. Reintenta sin contraseña para dar acceso a la cuenta existente."
        : error instanceof Error ? error.message : "No se pudo dar acceso." },
      { status: conflict ? 409 : 400 },
    );
  }
}
