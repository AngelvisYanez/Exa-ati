import { NextResponse } from "next/server";
import { verifyAuth } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import { forbiddenResponse, requireModule } from "@/services/sri-api/rbac";

function num(value: string | number | null | undefined): number {
  return Number(value) || 0;
}

interface PlanSaleRow {
  plan_codigo: string;
  plan_nombre: string | null;
  plan_periodo: string | null;
  precio_mensual: string | number | null;
  precio_anual: string | number | null;
  total: string | number;
  activas: string | number;
}

interface PlanRevenueRow {
  plan_codigo: string;
  total: string | number;
  pagos: string | number;
}

/**
 * Embudo comercial del panel admin: leads → registros → cuentas →
 * suscripciones activas → pagos aprobados, más ventas por plan y
 * usuarios registrados recientes.
 */
export async function GET(req: Request) {
  try {
    const user = await verifyAuth(req);
    await requireModule(user, "admin");

    const [
      leads,
      leads30d,
      usuarios,
      usuariosActivos,
      usuarios30d,
      cuentasActivas,
      suscripcionesActivas,
      pagos,
      pagos30d,
      registrosPorMes,
      planRows,
      revenueRows,
      usuariosRecientes,
      leadsRecientes,
    ] = await Promise.all([
      db
        .queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM leads_marketing`)
        .catch(() => null),
      db
        .queryOne<{ c: string | number }>(
          `SELECT COUNT(*) AS c FROM leads_marketing WHERE created_at >= NOW() - INTERVAL '30 days'`
        )
        .catch(() => null),
      db
        .queryOne<{ c: string | number }>(`SELECT COUNT(*) AS c FROM usuarios`)
        .catch(() => null),
      db
        .queryOne<{ c: string | number }>(
          `SELECT COUNT(*) AS c FROM usuarios WHERE COALESCE(activo, true) = true`
        )
        .catch(() => null),
      db
        .queryOne<{ c: string | number }>(
          `SELECT COUNT(*) AS c FROM usuarios WHERE created_at >= NOW() - INTERVAL '30 days'`
        )
        .catch(() => null),
      db
        .queryOne<{ c: string | number }>(
          `SELECT COUNT(*) AS c FROM cuentas WHERE activo = true`
        )
        .catch(() => null),
      db
        .queryOne<{ c: string | number }>(
          `SELECT COUNT(*) AS c FROM cuentas
           WHERE activo = true
             AND COALESCE(plan_estado, 'activo') IN ('activo', 'gracia')`
        )
        .catch(() => null),
      db
        .queryOne<{ c: string | number; total: string | number }>(
          `SELECT COUNT(*) AS c, COALESCE(SUM(monto_centavos), 0) AS total
           FROM pagos_suscripcion WHERE estado = 'aprobado'`
        )
        .catch(() => null),
      db
        .queryOne<{ c: string | number; total: string | number }>(
          `SELECT COUNT(*) AS c, COALESCE(SUM(monto_centavos), 0) AS total
           FROM pagos_suscripcion
           WHERE estado = 'aprobado'
             AND COALESCE(confirmed_at, created_at) >= NOW() - INTERVAL '30 days'`
        )
        .catch(() => null),
      db
        .queryAll<{ mes: string; c: string | number }>(
          `SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS mes,
                  COUNT(*) AS c
           FROM usuarios
           WHERE created_at >= NOW() - INTERVAL '12 months'
           GROUP BY date_trunc('month', created_at)
           ORDER BY mes ASC`
        )
        .catch(() => []),
      db
        .queryAll<PlanSaleRow>(
          `SELECT c.plan_codigo,
                  COALESCE(p.nombre, c.plan_codigo) AS plan_nombre,
                  c.plan_periodo,
                  p.precio_mensual,
                  p.precio_anual,
                  COUNT(*) AS total,
                  COUNT(*) FILTER (
                    WHERE COALESCE(c.plan_estado, 'activo') IN ('activo', 'gracia')
                  ) AS activas
           FROM cuentas c
           LEFT JOIN planes_suscripcion p ON p.codigo = c.plan_codigo
           WHERE c.activo = true AND c.plan_codigo IS NOT NULL
           GROUP BY c.plan_codigo, p.nombre, c.plan_periodo, p.precio_mensual, p.precio_anual`
        )
        .catch(() => []),
      db
        .queryAll<PlanRevenueRow>(
          `SELECT plan_codigo,
                  COALESCE(SUM(monto_centavos), 0) AS total,
                  COUNT(*) AS pagos
           FROM pagos_suscripcion
           WHERE estado = 'aprobado'
           GROUP BY plan_codigo`
        )
        .catch(() => []),
      db
        .queryAll<{
          id: string;
          email: string | null;
          nombre: string | null;
          rol: string | null;
          created_at: string | Date | null;
          plan_codigo: string | null;
          plan_estado: string | null;
          plan_vigente_hasta: string | Date | null;
        }>(
          `SELECT u.id, u.email, u.nombre, u.rol, u.created_at,
                  COALESCE(c.plan_codigo, t.plan_codigo) AS plan_codigo,
                  COALESCE(c.plan_estado, t.plan_estado, 'sin-plan') AS plan_estado,
                  COALESCE(c.plan_vigente_hasta, t.plan_vigente_hasta) AS plan_vigente_hasta
           FROM usuarios u
           LEFT JOIN tenants t ON t.id = u.tenant_id
           LEFT JOIN LATERAL (
             SELECT c2.plan_codigo, c2.plan_estado, c2.plan_vigente_hasta
             FROM cuentas c2
             WHERE c2.id = t.cuenta_id OR c2.owner_usuario_id = u.id
             ORDER BY (c2.id = t.cuenta_id) DESC NULLS LAST, c2.updated_at DESC
             LIMIT 1
           ) c ON true
           ORDER BY u.created_at DESC NULLS LAST
           LIMIT 12`
        )
        .catch(() => []),
      db
        .queryAll<{
          id: string;
          nombre: string;
          email: string;
          telefono: string;
          ciudad: string;
          perfil: string;
          fuente: string;
          created_at: string | Date;
        }>(
          `SELECT id, nombre, email, telefono, ciudad, perfil, fuente, created_at
           FROM leads_marketing
           ORDER BY created_at DESC
           LIMIT 6`
        )
        .catch(() => []),
    ]);

    const revenueByPlan = new Map<
      string,
      { ingresos: number; pagos: number }
    >();
    for (const row of revenueRows) {
      revenueByPlan.set(row.plan_codigo, {
        ingresos: num(row.total) / 100,
        pagos: num(row.pagos),
      });
    }

    const plansMap = new Map<
      string,
      {
        planCodigo: string;
        plan: string;
        activas: number;
        total: number;
        mrrEstimado: number;
        ingresosCobrados: number;
        pagosAprobados: number;
      }
    >();

    for (const row of planRows) {
      const current = plansMap.get(row.plan_codigo) || {
        planCodigo: row.plan_codigo,
        plan: row.plan_nombre || row.plan_codigo,
        activas: 0,
        total: 0,
        mrrEstimado: 0,
        ingresosCobrados: 0,
        pagosAprobados: 0,
      };
      const activas = num(row.activas);
      const mensual = num(row.precio_mensual);
      const anual = row.precio_anual != null ? num(row.precio_anual) : mensual * 10;

      current.activas += activas;
      current.total += num(row.total);
      current.mrrEstimado +=
        row.plan_periodo === "anual" ? activas * (anual / 12) : activas * mensual;
      plansMap.set(row.plan_codigo, current);
    }

    for (const [codigo, revenue] of revenueByPlan) {
      const current = plansMap.get(codigo);
      if (current) {
        current.ingresosCobrados = revenue.ingresos;
        current.pagosAprobados = revenue.pagos;
      } else {
        plansMap.set(codigo, {
          planCodigo: codigo,
          plan: codigo,
          activas: 0,
          total: 0,
          mrrEstimado: 0,
          ingresosCobrados: revenue.ingresos,
          pagosAprobados: revenue.pagos,
        });
      }
    }

    const ventasPorPlan = [...plansMap.values()]
      .map((p) => ({
        ...p,
        mrrEstimado: Math.round(p.mrrEstimado * 100) / 100,
      }))
      .sort((a, b) => b.activas - a.activas || b.ingresosCobrados - a.ingresosCobrados);

    return NextResponse.json({
      funnel: {
        leads: num(leads?.c),
        leads30d: num(leads30d?.c),
        registros: num(usuarios?.c),
        registrosActivos: num(usuariosActivos?.c),
        registros30d: num(usuarios30d?.c),
        cuentas: num(cuentasActivas?.c),
        suscripciones: num(suscripcionesActivas?.c),
        pagos: num(pagos?.c),
        pagos30d: num(pagos30d?.c),
        ingresosCobrados: num(pagos?.total) / 100,
        ingresos30d: num(pagos30d?.total) / 100,
      },
      registrosPorMes: registrosPorMes.map((r) => ({
        mes: r.mes,
        registros: num(r.c),
      })),
      ventasPorPlan,
      usuariosRecientes: usuariosRecientes.map((u) => ({
        id: u.id,
        email: u.email || "—",
        nombre: u.nombre,
        rol: u.rol,
        planCodigo: u.plan_codigo,
        planEstado: u.plan_estado || "sin-plan",
        vigenteHasta: u.plan_vigente_hasta,
        createdAt: u.created_at,
      })),
      leadsRecientes: leadsRecientes.map((l) => ({
        id: l.id,
        nombre: l.nombre,
        email: l.email,
        telefono: l.telefono,
        ciudad: l.ciudad,
        perfil: l.perfil,
        fuente: l.fuente,
        createdAt: l.created_at,
      })),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error interno";
    if (message.includes("Acceso denegado")) return forbiddenResponse(message);
    return NextResponse.json(
      { message },
      { status: message.startsWith("No autorizado") ? 401 : 500 }
    );
  }
}
