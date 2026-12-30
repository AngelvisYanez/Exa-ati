import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { sincronizarWhatsApp, tipoDestino } from '@/services/sri-api/whatsapp-service';
import { leerQr } from '@/services/sri-api/waha';
import { getPlanCodigoForTenant } from '@/services/sri-api/membership';
import { usoWhatsappAti } from '@/services/billing/consumos-ati';
import { AVISOS_WHATSAPP, avisosActivos, avisosDelPlan, planQueIncluye, topeDiarioPlan } from '@/lib/avisos-whatsapp';
import { planAti } from '@/lib/plan-unico';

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
      `SELECT tenant_id, whatsapp_numero, whatsapp_estado, whatsapp_destino, whatsapp_destino_nombre, whatsapp_notif_documentos,
              whatsapp_notif_generacion, notif_generacion, whatsapp_avisos, whatsapp_limite_diario
       FROM emisores WHERE id = $1`,
      [activo.id]
    );

    const planCodigo = emisor.tenant_id ? await getPlanCodigoForTenant(emisor.tenant_id) : null;
    const incluidos = avisosDelPlan(planCodigo);
    const activos = avisosActivos(emisor, planCodigo);
    const uso = emisor.tenant_id
      ? await usoWhatsappAti(emisor.tenant_id, activo.id).catch((error) => {
        console.error('[WhatsApp Status] No se pudo leer el uso:', error);
        return null;
      })
      : null;

    return NextResponse.json({
      success: true,
      whatsappNumero: emisor.whatsapp_numero,
      whatsappDestino: emisor.whatsapp_destino ?? null,
      whatsappDestinoNombre: emisor.whatsapp_destino_nombre ?? null,
      whatsappDestinoTipo: tipoDestino(emisor.whatsapp_destino),
      whatsappEstado: emisor.whatsapp_estado || 'DESCONECTADO',
      qr,
      servicioDisponible,
      notifDocumentos: !!emisor.whatsapp_notif_documentos,
      notifGeneracion: !!emisor.whatsapp_notif_generacion,
      canalActivo: !!emisor.notif_generacion,
      avisos: AVISOS_WHATSAPP.map((aviso) => ({
        codigo: aviso.codigo,
        nombre: aviso.nombre,
        detalle: aviso.detalle,
        incluido: incluidos.includes(aviso.codigo),
        activo: activos.includes(aviso.codigo),
        disponibleEn: incluidos.includes(aviso.codigo) ? null : planQueIncluye(aviso.codigo),
      })),
      limiteDiario: emisor.whatsapp_limite_diario ?? null,
      topeDiario: topeDiarioPlan(planCodigo),
      cupoMensual: planAti(planCodigo)?.whatsapp ?? null,
      uso,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error: any) {
    console.error('[WhatsApp Status Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error al obtener estado de WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
