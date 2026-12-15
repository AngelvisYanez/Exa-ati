import { demoIdSchema, editarDemoSchema, mesDemoSchema, sesionDemoSchema } from "@/lib/schemas/demo-agenda";
import {
  createDemoSesion,
  DemoAgendaError,
  listDemoAsistentes,
  listDemoSesiones,
  updateDemoSesion,
} from "@/services/marketing/demo-agenda";
import { verifyAuth } from "@/services/sri-api/auth-helper";

const noStore = { "Cache-Control": "no-store" };

async function adminDemo(request: Request, run: () => Promise<Response>) {
  try {
    if (request.headers.has("x-exa-api-key")) {
      return Response.json({ message: "Inicia sesión con tu cuenta de administración." }, { status: 401 });
    }
    const user = await verifyAuth(request);
    if (user.rol !== "SUPERADMIN") {
      return Response.json({ message: "Acceso reservado a superadministración." }, { status: 403 });
    }
    return await run();
  } catch (error) {
    if (error instanceof DemoAgendaError) {
      return Response.json({ message: error.message }, { status: error.status });
    }
    if (error instanceof Error && error.message.startsWith("No autorizado")) {
      return Response.json({ message: "Inicia sesión con tu cuenta de administración." }, { status: 401 });
    }
    console.error("[demo-agenda] No se pudo completar la operación de administración.");
    return Response.json({ message: "No pudimos completar la operación. Intenta de nuevo." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  return adminDemo(request, async () => {
    const params = new URL(request.url).searchParams;
    if (params.has("sesionId")) {
      const id = demoIdSchema.safeParse(params.get("sesionId"));
      if (!id.success) return Response.json({ message: "Selecciona una sesión válida." }, { status: 400 });
      return Response.json({ asistentes: await listDemoAsistentes(id.data) }, { headers: noStore });
    }
    const month = mesDemoSchema.safeParse(params.get("mes"));
    if (!month.success) return Response.json({ message: "El mes debe tener el formato AAAA-MM." }, { status: 400 });
    return Response.json({ sesiones: await listDemoSesiones(month.data) }, { headers: noStore });
  });
}

export async function POST(request: Request) {
  return adminDemo(request, async () => {
    const parsed = sesionDemoSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ message: "Revisa la fecha, la hora, los cupos y el enlace HTTPS." }, { status: 400 });
    }
    const id = await createDemoSesion(parsed.data);
    return Response.json({ id }, { status: 201 });
  });
}

export async function PATCH(request: Request) {
  return adminDemo(request, async () => {
    const parsed = editarDemoSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ message: "Revisa los datos de la sesión." }, { status: 400 });
    }
    await updateDemoSesion(parsed.data);
    return Response.json({ id: parsed.data.id });
  });
}
