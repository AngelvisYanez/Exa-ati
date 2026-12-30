import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { getEmisorActivo } from '@/services/sri-api/user-resolver';
import { DestinoInvalido, guardarDestino } from '@/services/sri-api/whatsapp-service';
import { WahaError } from '@/services/sri-api/waha';
import { getPlanCodigoForTenant } from '@/services/sri-api/membership';
import { avisosDelPlan, esAvisoWhatsApp, topeDiarioPlan, type AvisoWhatsApp } from '@/lib/avisos-whatsapp';

class PreferenciaInvalida extends Error {}

/** Lista de avisos elegidos: solo códigos conocidos que el plan incluye, sin repetir. */
function leerAvisos(valor: unknown, planCodigo: string | null): AvisoWhatsApp[] {
  if (!Array.isArray(valor) || !valor.every(esAvisoWhatsApp)) throw new PreferenciaInvalida('Elige avisos de la lista.');
  const incluidos = avisosDelPlan(planCodigo);
  if (valor.some((codigo) => !incluidos.includes(codigo))) {
    throw new PreferenciaInvalida('Tu plan no incluye alguno de esos avisos. Mejora tu plan para recibirlos.');
  }
  return [...new Set(valor)];
}

/** Límite diario propio: null usa el tope del plan; si no, un entero entre 1 y ese tope. */
function leerLimite(valor: unknown, tope: number): number | null {
  if (valor === null) return null;
  if (!Number.isInteger(valor) || (valor as number) < 1 || (valor as number) > tope) {
    throw new PreferenciaInvalida(tope > 0
      ? `Elige entre 1 y ${tope} notificaciones al día.`
      : 'Tu plan no incluye notificaciones por WhatsApp.');
  }
  return valor as number;
}

/**
 * Guarda solo lo que llega en el cuerpo. `destino` es un número, `{ tipo: 'grupo' | 'canal', id }`,
 * o vacío/null para devolver los avisos al chat propio.
 */
export async function PUT(req: Request) {
  try {
    const user = await verifyAuth(req);
    const emisor = await getEmisorActivo(user, req);
    if (!emisor) return NextResponse.json({ message: 'Emisor no encontrado' }, { status: 404 });
    const { notifDocumentos, notifGeneracion, destino, avisos, limiteDiario } = await req.json();

    // Se valida todo antes de guardar nada: un dato inválido no deja la configuración a medias.
    let avisosElegidos: AvisoWhatsApp[] | undefined;
    let limite: number | null | undefined;
    if (avisos !== undefined || limiteDiario !== undefined) {
      const fila = await db.queryOne<{ tenant_id: string | null }>('SELECT tenant_id FROM emisores WHERE id = $1', [emisor.id]);
      const planCodigo = fila?.tenant_id ? await getPlanCodigoForTenant(fila.tenant_id) : null;
      if (avisos !== undefined) avisosElegidos = leerAvisos(avisos, planCodigo);
      if (limiteDiario !== undefined) limite = leerLimite(limiteDiario, topeDiarioPlan(planCodigo));
    }

    const destinoGuardado = destino === undefined ? undefined : await guardarDestino(emisor.id, destino);

    if (avisosElegidos) {
      // Los interruptores anteriores siguen la lista, por si se vuelve a una versión que solo los conoce.
      await db.query(
        `UPDATE emisores SET whatsapp_avisos = $1, whatsapp_notif_documentos = $2, whatsapp_notif_generacion = $3, updated_at = NOW()
         WHERE id = $4`,
        [avisosElegidos.join(','), avisosElegidos.includes('descargas'), avisosElegidos.includes('riesgo'), emisor.id]
      );
    }
    if (limite !== undefined) {
      await db.query('UPDATE emisores SET whatsapp_limite_diario = $1, updated_at = NOW() WHERE id = $2', [limite, emisor.id]);
    }

    // Interruptores anteriores (descargas y riesgo): si ya hay una lista elegida, también se refleja en ella.
    const ajustarLista = async (codigo: AvisoWhatsApp, encender: boolean) => {
      const fila = await db.queryOne<{ whatsapp_avisos: string | null }>('SELECT whatsapp_avisos FROM emisores WHERE id = $1', [emisor.id]);
      if (fila?.whatsapp_avisos == null) return;
      const lista = fila.whatsapp_avisos.split(',').filter((c) => c && c !== codigo);
      if (encender) lista.push(codigo);
      await db.query('UPDATE emisores SET whatsapp_avisos = $1 WHERE id = $2', [lista.join(','), emisor.id]);
    };
    if (notifDocumentos !== undefined && !avisosElegidos) {
      await db.query('UPDATE emisores SET whatsapp_notif_documentos = $1, updated_at = NOW() WHERE id = $2',
        [Boolean(notifDocumentos), emisor.id]);
      await ajustarLista('descargas', Boolean(notifDocumentos));
    }
    if (notifGeneracion !== undefined && !avisosElegidos) {
      await db.query('UPDATE emisores SET whatsapp_notif_generacion = $1, updated_at = NOW() WHERE id = $2',
        [Boolean(notifGeneracion), emisor.id]);
      await ajustarLista('riesgo', Boolean(notifGeneracion));
    }

    return NextResponse.json({
      success: true,
      message: 'Preferencias de notificaciones de WhatsApp actualizadas correctamente',
      notifDocumentos,
      notifGeneracion,
      ...(avisosElegidos && { avisos: avisosElegidos }),
      ...(limite !== undefined && { limiteDiario: limite }),
      ...(destinoGuardado && { destino: destinoGuardado.destino, destinoNombre: destinoGuardado.nombre, destinoTipo: destinoGuardado.tipo })
    });
  } catch (error: any) {
    if (error instanceof DestinoInvalido || error instanceof PreferenciaInvalida) {
      return NextResponse.json({ message: error.message }, { status: 400 });
    }
    console.error('[WhatsApp Preferences Error]', error);
    if (error instanceof WahaError) {
      return NextResponse.json(
        { message: 'No pudimos comprobar el destino porque WhatsApp no responde. Inténtalo en un momento.' },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { message: error.message || 'Error al guardar preferencias de WhatsApp' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
