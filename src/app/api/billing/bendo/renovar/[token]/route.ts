import { clientKey, rateLimit } from "@/lib/rate-limit";
import { pagarRenovacion, RenovacionError } from "@/services/billing/renovacion";

/**
 * Público: el cliente pulsa «Pagar» en el link de renovación y pasa a BENDO. Solo POST, porque las
 * vistas previas del correo abren los links con GET y crearían pagos vacíos.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const volver = (resultado: string) => new Response(null, { status: 303, headers: { Location: `/renovar/${encodeURIComponent(token)}?resultado=${resultado}` } });
  if (!rateLimit(clientKey(req, "renovar"), { limit: 10, windowMs: 60_000 }).ok) return volver("espera");
  try {
    return new Response(null, { status: 303, headers: { Location: await pagarRenovacion(token) } });
  } catch (error) {
    if (!(error instanceof RenovacionError)) console.error("[renovación] pagar", error instanceof Error ? error.message : error);
    return volver(error instanceof RenovacionError ? error.motivo : "error");
  }
}
