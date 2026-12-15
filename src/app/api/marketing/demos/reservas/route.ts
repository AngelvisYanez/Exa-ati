import { clientKey, rateLimit } from "@/lib/rate-limit";
import { reservaDemoSchema } from "@/lib/schemas/demo-agenda";
import { DemoAgendaError, enviarConfirmacionDemo, reservarDemo } from "@/services/marketing/demo-agenda";

export async function POST(request: Request) {
  const limit = rateLimit(clientKey(request, "demo-reservas"), { limit: 8, windowMs: 60_000 });
  if (!limit.ok) {
    return Response.json({ message: "Demasiados intentos. Espera un momento." }, {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfterSec) },
    });
  }

  const parsed = reservaDemoSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ message: "Revisa tus datos.", fields: parsed.error.flatten().fieldErrors }, { status: 400 });
  }

  try {
    const { confirmacion, enlace } = await reservarDemo(parsed.data);
    const correoEstado = enlace
      ? await enviarConfirmacionDemo(parsed.data, confirmacion, enlace)
      : confirmacion.correoEstado;
    return Response.json({ confirmacion: { ...confirmacion, correoEstado } }, {
      status: enlace ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DemoAgendaError) {
      return Response.json({ message: error.message, code: error.code }, { status: error.status });
    }
    console.error("[demo-agenda] No se pudo confirmar la reserva.");
    return Response.json({ message: "No pudimos confirmar la reserva. Intenta de nuevo." }, { status: 503 });
  }
}
