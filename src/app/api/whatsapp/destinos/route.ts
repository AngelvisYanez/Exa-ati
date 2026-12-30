import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { DestinoInvalido, listarDestinos } from '@/services/sri-api/whatsapp-service';
import { WahaError } from '@/services/sri-api/waha';

/** Grupos y canales del número vinculado donde se pueden publicar los avisos. */
export async function GET(req: Request) {
  try {
    const user = await verifyAuth(req);
    const emisor = await getEmisorActivo(user, req);
    if (!emisor) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });
    const { grupos, canales } = await listarDestinos(emisor.id);
    return NextResponse.json({ success: true, grupos, canales }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    if (error instanceof DestinoInvalido) return NextResponse.json({ message: error.message }, { status: 409 });
    console.error('[WhatsApp Destinos Error]', error);
    if (error instanceof WahaError) {
      return NextResponse.json(
        { message: 'No pudimos leer los grupos porque WhatsApp no responde. Inténtalo en un momento.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { message: error.message || 'Error al listar grupos y canales de WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
