import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { planAti } from '@/lib/plan-unico';
import { vincularWhatsApp } from '@/services/sri-api/whatsapp-service';
import { WahaError } from '@/services/sri-api/waha';

/** Abre la sesión de WhatsApp de la empresa. El QR se lee en /api/whatsapp/status. */
export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    if (planAti(user.planCodigo)?.whatsapp === 0) {
      return NextResponse.json({ message: 'ATI Básico no incluye notificaciones por WhatsApp.' }, { status: 403 });
    }
    const emisor = await getEmisorActivo(user, req);
    if (!emisor) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });

    const { estado, numero } = await vincularWhatsApp(emisor.id);
    return NextResponse.json({ success: true, estado, numero });
  } catch (error: any) {
    console.error('[WhatsApp Connect Error]', error);
    if (error instanceof WahaError) {
      return NextResponse.json(
        { message: 'El servicio de WhatsApp no está disponible. Inténtalo más tarde.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { message: error.message || 'Error al conectar WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
