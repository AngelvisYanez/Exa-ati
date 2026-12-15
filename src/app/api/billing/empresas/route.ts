import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/services/sri-api/db";
import { verifyAuth, requireTenantId } from "@/services/sri-api/auth-helper";
import { cuentaDeSuscripcion } from "@/services/billing/plan-unico";
import { esSuscripcionAti } from "@/lib/plan-unico";

const schema = z.object({ nombre: z.string().trim().min(2).max(255), ruc: z.string().trim().regex(/^\d{13}$/) });

export async function GET(req: Request) {
  try {
    const user = await verifyAuth(req);
    const cuenta = await cuentaDeSuscripcion(requireTenantId(user));
    if (!cuenta || cuenta.propietario !== user.sub || !esSuscripcionAti(cuenta.codigo)) {
      return NextResponse.json({ message: "Solo el propietario gestiona los RUC adicionales." }, { status: 403 });
    }
    const data = await db.queryAll(
      `SELECT id, nombre, ruc, ruc_adicional_hasta AS vence FROM tenants
       WHERE cuenta_id = $1 AND activo AND ruc_adicional ORDER BY nombre, id`, [cuenta.id],
    );
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ message: "No se pudieron cargar los RUC adicionales." }, { status: 403 });
  }
}

export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    const cuenta = await cuentaDeSuscripcion(requireTenantId(user));
    if (!cuenta || cuenta.propietario !== user.sub || !esSuscripcionAti(cuenta.codigo)) {
      return NextResponse.json({ message: "Solo el propietario puede agregar empresas." }, { status: 403 });
    }
    if (cuenta.origen === "prueba" || cuenta.estado !== "activo" || !cuenta.vence || new Date(cuenta.vence) <= new Date()) {
      return NextResponse.json({ message: "Activa el plan base para agregar un RUC." }, { status: 409 });
    }
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ message: "Ingresa el nombre y un RUC de 13 dígitos." }, { status: 400 });

    const { nombre, ruc } = parsed.data;
    const id = await db.transaction(async (client) => {
      await client.query("SELECT id FROM cuentas WHERE id = $1 FOR UPDATE", [cuenta.id]);
      const existente = (await client.query(
        "SELECT id, ruc_adicional FROM tenants WHERE cuenta_id = $1 AND ruc = $2 AND activo",
        [cuenta.id, ruc],
      )).rows[0];
      if (existente) {
        if (!existente.ruc_adicional) throw new Error("Este RUC ya es el principal de tu cuenta.");
        return existente.id as string;
      }
      const id = randomUUID();
      await client.query(
        `INSERT INTO tenants (id, nombre, ruc, cuenta_id, plan_codigo, ruc_adicional, updated_at)
         VALUES ($1, $2, $3, $4, $5, true, NOW())`, [id, nombre, ruc, cuenta.id, cuenta.codigo],
      );
      await client.query("INSERT INTO tenant_usuarios (tenant_id, usuario_id, rol) VALUES ($1, $2, 'ADMIN')", [id, user.sub]);
      return id;
    });
    return NextResponse.json({ data: { id } }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ message: error instanceof Error ? error.message : "No se pudo agregar el RUC." }, { status: 400 });
  }
}
