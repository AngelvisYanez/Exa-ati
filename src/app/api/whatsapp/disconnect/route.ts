import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { desvincularWhatsApp } from '@/services/sri-api/whatsapp-service';
import { WahaError } from '@/services/sri-api/waha';

export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    const emisor = await getEmisorActivo(user, req);
    if (!emisor) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });

    await desvincularWhatsApp(emisor.id);
    return NextResponse.json({
      success: true,
      message: 'WhatsApp desvinculado exitosamente',
      estado: 'DESCONECTADO'
    });
  } catch (error: any) {
    console.error('[WhatsApp Disconnect Error]', error);
    if (error instanceof WahaError) {
      return NextResponse.json(
        { message: 'No pudimos cerrar la sesión y tu WhatsApp sigue vinculado. Inténtalo más tarde o ciérrala en WhatsApp → Dispositivos vinculados.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { message: error.message || 'Error al desconectar WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
