import { NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';
import { leerArchivo } from '@/services/sri-api/archivo-asistente';
import { AssistantError, getAssistantAccess } from '@/services/sri-api/assistant-access';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';

/** Devuelve el texto de un archivo adjunto. No guarda el archivo ni ejecuta nada. */
export async function POST(req: Request) {
  try {
    const access = await getAssistantAccess(req);
    const limite = rateLimit(`archivo:${access.userId}`, { limit: 10, windowMs: 60_000 });
    if (!limite.ok) return NextResponse.json({ message: 'Espera un momento antes de adjuntar otro archivo.' }, { status: 429, headers: { 'Retry-After': String(limite.retryAfterSec) } });
    const cuerpo = await req.json().catch(() => null) as { nombre?: unknown; contenido?: unknown } | null;
    return NextResponse.json({ success: true, data: await leerArchivo(access.tenantId, cuerpo?.nombre, cuerpo?.contenido) });
  } catch (error) {
    if (error instanceof AssistantError || error instanceof CatalogoInvalido) return NextResponse.json({ message: error.message }, { status: error.status });
    if (error instanceof Error && error.message.startsWith('No autorizado')) return NextResponse.json({ message: 'Inicia sesión para usar el asistente.' }, { status: 401 });
    console.error('[asistente] Error al leer un archivo', { type: error instanceof Error ? error.name : 'Unknown' });
    return NextResponse.json({ message: 'No se pudo leer el archivo en este momento.' }, { status: 503 });
  }
}
