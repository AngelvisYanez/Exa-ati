import { NextResponse } from "next/server";
import { verifyAuth } from "@/services/sri-api/auth-helper";
import { db } from "@/services/sri-api/db";
import {
  BENDO_CODIGO, BendoError, getBendoAccessToken, getBendoConfig, getBendoPointOfSale,
} from "@/services/billing/bendo";

/** Prueba las credenciales guardadas: pide un token y consulta el punto de venta (como exacontable). */
export async function POST(req: Request) {
  const user = await verifyAuth(req).catch(() => null);
  if (user?.rol !== "SUPERADMIN") return NextResponse.json({ message: "Acceso denegado." }, { status: 403 });
  try {
    const cfg = await getBendoConfig({ requireActive: false });
    if (!cfg) throw new BendoError("Guarda primero Client ID y Client Secret.", 400);
    if (!cfg.checkoutBase) throw new BendoError("Falta la URL de checkout de BENDO para producción.", 400);
    const token = await getBendoAccessToken(cfg);
    const pointOfSale = await getBendoPointOfSale(cfg, token);
    await db.query("UPDATE metodos_pago SET validado_at = NOW() WHERE codigo = $1", [BENDO_CODIGO]);
    return NextResponse.json({
      success: true,
      ambiente: cfg.isSandbox ? "sandbox" : "producción",
      pointOfSale,
    });
  } catch (error) {
    const message = error instanceof BendoError ? error.message : "No se pudo probar la conexión con BENDO.";
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
