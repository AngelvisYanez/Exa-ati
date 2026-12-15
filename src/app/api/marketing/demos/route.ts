import { mesDemoSchema } from "@/lib/schemas/demo-agenda";
import { listDemoHorarios } from "@/services/marketing/demo-agenda";

export async function GET(request: Request) {
  const month = mesDemoSchema.safeParse(new URL(request.url).searchParams.get("mes"));
  if (!month.success) return Response.json({ message: "El mes debe tener el formato AAAA-MM." }, { status: 400 });
  try {
    return Response.json({ horarios: await listDemoHorarios(month.data) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    console.error("[demo-agenda] No se pudieron consultar los horarios.");
    return Response.json({ message: "No pudimos cargar los horarios. Intenta de nuevo." }, { status: 503 });
  }
}
