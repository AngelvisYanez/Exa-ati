import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { sendWhatsAppAlert } from '@/services/sri-api/whatsapp-service';
import { db } from '@/services/sri-api/db';
import { fetchTenantComprobantes } from '@/services/sri-api/audit-engine';
import { calculateTaxSummary } from '@/services/sri-api/tax-calculator';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { planAti } from '@/lib/plan-unico';

export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    if (planAti(user.planCodigo)?.whatsapp === 0) {
      return NextResponse.json({ message: "ATI Básico no incluye notificaciones por WhatsApp." }, { status: 403 });
    }
    const activo = await getEmisorActivo(user, req);
    const emisor = activo && await db.queryOne<any>(
      `SELECT ruc, tenant_id, razon_social FROM emisores WHERE id = $1`,
      [activo.id]
    );
    if (!emisor) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });

    const comprobantes = await fetchTenantComprobantes(emisor.tenant_id, emisor.ruc);
    const summary = calculateTaxSummary(comprobantes, emisor.ruc);

    const nowStr = new Date().toLocaleDateString('es-EC', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    const formattedMessage = `
🤖 *OFSERCONT IA | Notificación Tributaria* 
🗓️ *Fecha:* ${nowStr}

Hola *${emisor.razon_social}* 👋,
Este es el resumen de IVA de los comprobantes que tienes registrados:

📊 *RESUMEN DE IMPUESTOS*
📈 *Ventas (IVA cobrado):* $${summary.totalVentasIva.toFixed(2)}
📉 *Compras (Crédito Tributario):* $${summary.totalComprasIva.toFixed(2)}
✂️ *Retenciones Recibidas:* $${summary.totalRetencionesImporte.toFixed(2)}
━━━━━━━━━━━━━━━━━━━━
💰 *Total Estimado a Pagar al SRI:* *$${summary.ivaAPagarNeto.toFixed(2)}*

Este es un mensaje de prueba. Revisa el detalle en la plataforma antes de declarar.
    `.trim();

    const resultado = await sendWhatsAppAlert(emisor.tenant_id, emisor.ruc, formattedMessage, 'generacion');
    if (!resultado.sent) {
      return NextResponse.json(
        { message: resultado.detalle },
        { status: resultado.motivo === 'servicio' ? 502 : 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Notificación enviada exitosamente a WhatsApp',
      content: formattedMessage,
    });
  } catch (error: any) {
    console.error('[WhatsApp Send Test Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error al enviar notificación de WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
