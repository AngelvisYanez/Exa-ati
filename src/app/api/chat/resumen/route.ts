import { NextResponse } from 'next/server';
import { AssistantError, getAssistantAccess } from '@/services/sri-api/assistant-access';
import { getAssistantHome } from '@/services/sri-api/assistant-insights';

/** Cifras y pendientes del inicio del asistente. No necesita proveedor de IA. */
export async function GET(req: Request) {
  try {
    return NextResponse.json({ success: true, ...await getAssistantHome(req, await getAssistantAccess(req)) });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message.startsWith('No autorizado');
    return NextResponse.json(
      { message: error instanceof AssistantError ? error.message : 'El resumen no está disponible en este momento.' },
      { status: error instanceof AssistantError ? error.status : unauthorized ? 401 : 503 },
    );
  }
}
