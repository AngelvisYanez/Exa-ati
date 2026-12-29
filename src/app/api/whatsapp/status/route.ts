import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { sincronizarWhatsApp } from '@/services/sri-api/whatsapp-service';
import { leerQr } from '@/services/sri-api/waha';

/** Estado real de la sesión de la empresa y, mientras se vincula, el QR vigente. */
export async function GET(req: Request) {
  try {
    const user = await verifyAuth(req);
    const activo = await getEmisorActivo(user, req);
    if (!activo) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });

    let servicioDisponible = true;
    let qr: string | null = null;
    try {
      const sesion = await sincronizarWhatsApp(activo.id);
      if (sesion.qrListo) qr = await leerQr(activo.id);
    } catch (error) {
      servicioDisponible = false;
      console.error('[WhatsApp Status] No se pudo consultar WAHA:', error);
    }

    const emisor = await db.queryOne<any>(
      `SELECT whatsapp_numero, whatsapp_estado, whatsapp_destino, whatsapp_notif_documentos, whatsapp_notif_generacion, notif_generacion
       FROM emisores WHERE id = $1`,
      [activo.id]
    );

    return NextResponse.json({
      success: true,
      whatsappNumero: emisor.whatsapp_numero,
      whatsappDestino: emisor.whatsapp_destino ?? null,
      whatsappEstado: emisor.whatsapp_estado || 'DESCONECTADO',
      qr,
      servicioDisponible,
      notifDocumentos: !!emisor.whatsapp_notif_documentos,
      notifGeneracion: !!emisor.whatsapp_notif_generacion,
      canalActivo: !!emisor.notif_generacion
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    console.error('[WhatsApp Status Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error al obtener estado de WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
