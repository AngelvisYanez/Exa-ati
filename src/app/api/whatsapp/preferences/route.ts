import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { DestinoInvalido, guardarDestino } from '@/services/sri-api/whatsapp-service';
import { WahaError } from '@/services/sri-api/waha';

/** Guarda solo lo que llega en el cuerpo. `destino` vacío o null devuelve los avisos al chat propio. */
export async function PUT(req: Request) {
  try {
    const user = await verifyAuth(req);
    const emisor = await getEmisorActivo(user, req);
    if (!emisor) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });
    const { notifDocumentos, notifGeneracion, destino } = await req.json();

    const destinoGuardado = destino === undefined ? undefined : await guardarDestino(emisor.id, destino);

    if (notifDocumentos !== undefined) {
      await db.query('UPDATE emisores SET whatsapp_notif_documentos = $1, updated_at = NOW() WHERE id = $2',
        [Boolean(notifDocumentos), emisor.id]);
    }
    if (notifGeneracion !== undefined) {
      await db.query('UPDATE emisores SET whatsapp_notif_generacion = $1, updated_at = NOW() WHERE id = $2',
        [Boolean(notifGeneracion), emisor.id]);
    }

    return NextResponse.json({
      success: true,
      message: 'Preferencias de notificaciones de WhatsApp actualizadas correctamente',
      notifDocumentos,
      notifGeneracion,
      destino: destinoGuardado
    });
  } catch (error: any) {
    if (error instanceof DestinoInvalido) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    console.error('[WhatsApp Preferences Error]', error);
    if (error instanceof WahaError) {
      return NextResponse.json(
        { message: 'No pudimos comprobar el número porque WhatsApp no responde. Inténtalo en un momento.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { message: error.message || 'Error al guardar preferencias de WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
