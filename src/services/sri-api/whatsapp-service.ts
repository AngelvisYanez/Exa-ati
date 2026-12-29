import { randomUUID } from "node:crypto";
import { CupoAtiAgotado, liberarNotificacionAti, reservarConsumoAti } from "@/services/billing/consumos-ati";
import { db } from './db';
import { borrarSesion, buscarChat, crearSesion, enviarTexto, iniciarSesion, leerSesion, wahaConfigurado, WahaError } from './waha';

export type NotificationType = 'documentos' | 'generacion';

export type WhatsAppResultado =
  | { sent: true }
  | { sent: false; motivo: 'sin-vincular' | 'canal-apagado' | 'preferencia' | 'cupo' | 'servicio'; detalle: string };

export type EstadoWhatsApp = {
  estado: 'DESCONECTADO' | 'VINCULANDO' | 'CONECTADO';
  numero: string | null;
  /** Cuenta que recibe los avisos; null si la sesión no puede enviar ahora. */
  chatId: string | null;
  /** WAHA muestra un QR listo para escanear. */
  qrListo: boolean;
};

/**
 * Compara lo guardado con la sesión real de WAHA y corrige la base. Lanza si WAHA no responde:
 * una caída del servicio no significa que el cliente se haya desvinculado.
 */
export async function sincronizarWhatsApp(emisorId: string): Promise<EstadoWhatsApp> {
  const fila = await db.queryOne<any>('SELECT whatsapp_numero, whatsapp_estado FROM emisores WHERE id = $1', [emisorId]);
  const previo: EstadoWhatsApp['estado'] = fila?.whatsapp_estado || 'DESCONECTADO';
  const numeroPrevio: string | null = fila?.whatsapp_numero ?? null;
  if (previo === 'DESCONECTADO' && !numeroPrevio) return { estado: previo, numero: null, chatId: null, qrListo: false };

  const sesion = await leerSesion(emisorId);
  // `me.id` llega como 593987654321@c.us.
  const digitos = sesion?.me?.id?.match(/^\d+/)?.[0];
  let estado = previo;
  let numero = numeroPrevio;
  let chatId: string | null = null;

  if (!sesion) {
    estado = 'DESCONECTADO';
    numero = null;
  } else if (sesion.status === 'WORKING') {
    if (digitos) {
      estado = 'CONECTADO';
      numero = `+${digitos}`;
      chatId = `${digitos}@c.us`;
    }
  } else if (sesion.status === 'STOPPED') {
    // WAHA se reinició sin levantar las sesiones: la del cliente sigue vinculada.
    if (previo === 'CONECTADO') await iniciarSesion(emisorId);
    else estado = 'DESCONECTADO';
  } else if (sesion.status === 'FAILED') {
    // QR vencido o sesión cerrada desde el celular. Se conserva el número por si WAHA se recupera.
    estado = 'DESCONECTADO';
    if (previo === 'VINCULANDO') numero = null;
  } else if (sesion.status === 'SCAN_QR_CODE') {
    estado = 'VINCULANDO';
    numero = null;
  }
  // STARTING y los estados que no conocemos no cambian nada.

  if (estado !== previo || numero !== numeroPrevio) {
    // Vincular es pedir avisos: enciende el canal solo en ese momento, para respetar a quien lo apague después.
    // La condición sobre el estado previo evita pisar una desvinculación simultánea.
    await db.query(
      `UPDATE emisores SET whatsapp_estado = $1, whatsapp_numero = $2,
              notif_generacion = CASE WHEN $3 = 'si' THEN true ELSE notif_generacion END, updated_at = NOW()
       WHERE id = $4 AND COALESCE(whatsapp_estado, 'DESCONECTADO') = $5`,
      [estado, numero, previo === 'VINCULANDO' && estado === 'CONECTADO' ? 'si' : 'no', emisorId, previo]
    );
  }
  return { estado, numero, chatId, qrListo: sesion?.status === 'SCAN_QR_CODE' };
}

/** Deja la sesión de la empresa lista para mostrar su QR, o la recupera si seguía vinculada. */
export async function vincularWhatsApp(emisorId: string): Promise<EstadoWhatsApp> {
  let sesion = await leerSesion(emisorId);
  if (sesion?.status === 'FAILED') {
    // Las credenciales de una sesión fallida ya no sirven: se empieza de cero.
    await borrarSesion(emisorId);
    sesion = null;
  }
  if (!sesion) await crearSesion(emisorId);
  else if (sesion.status === 'STOPPED') await iniciarSesion(emisorId);
  await db.query(
    `UPDATE emisores SET whatsapp_estado = 'VINCULANDO', whatsapp_numero = NULL, updated_at = NOW() WHERE id = $1`,
    [emisorId]
  );
  return sincronizarWhatsApp(emisorId);
}

export class DestinoInvalido extends Error {}

/** Deja el número en formato internacional sin `+`. Sin código de país se asume Ecuador. */
export function normalizarDestino(valor: string): string | null {
  const limpio = valor.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(limpio)) return null;
  let digitos = limpio.replace('+', '');
  if (!limpio.startsWith('+')) {
    if (/^09\d{8}$/.test(digitos)) digitos = `593${digitos.slice(1)}`;
    else if (/^9\d{8}$/.test(digitos)) digitos = `593${digitos}`;
    else if (!digitos.startsWith('593')) return null;
  }
  // Error habitual: +593 09…
  digitos = digitos.replace(/^5930/, '593');
  if (digitos.startsWith('593')) return /^593(9\d{8}|[2-7]\d{7})$/.test(digitos) ? digitos : null;
  return /^[1-9]\d{7,14}$/.test(digitos) ? digitos : null;
}

/**
 * Guarda el número que recibe los avisos, tras comprobar que tiene WhatsApp. Vacío vuelve al chat propio.
 * Lanza DestinoInvalido si el usuario debe corregir algo y WahaError si no se pudo comprobar.
 */
export async function guardarDestino(emisorId: string, valor: unknown): Promise<string | null> {
  if (valor === null || (typeof valor === 'string' && !valor.trim())) {
    await db.query('UPDATE emisores SET whatsapp_destino = NULL, updated_at = NOW() WHERE id = $1', [emisorId]);
    return null;
  }
  const digitos = typeof valor === 'string' ? normalizarDestino(valor) : null;
  if (!digitos) {
    throw new DestinoInvalido('Revisa el número: usa 09XXXXXXXX o, si es de otro país, + y el código del país.');
  }
  const sesion = await sincronizarWhatsApp(emisorId);
  if (sesion.estado !== 'CONECTADO') throw new DestinoInvalido('Vincula primero el WhatsApp de la empresa.');
  if (!sesion.chatId) throw new WahaError('La sesión se está reconectando.', null);

  const chat = await buscarChat(emisorId, digitos);
  if (!chat) throw new DestinoInvalido('Ese número no tiene WhatsApp. Revísalo o usa otro.');
  // WhatsApp puede registrar el número con otra escritura en algunos países; se guarda la suya.
  const destino = `+${chat.match(/^(\d+)@c\.us$/)?.[1] ?? digitos}`;
  if (destino === sesion.numero) {
    throw new DestinoInvalido('Ese es el número vinculado. Usa otro o deja los avisos en tu propio chat.');
  }
  // Si se desvinculó mientras se comprobaba, no debe quedar un destino guardado.
  const { rowCount } = await db.query(
    `UPDATE emisores SET whatsapp_destino = $1, updated_at = NOW() WHERE id = $2 AND whatsapp_estado = 'CONECTADO'`,
    [destino, emisorId]
  );
  if (!rowCount) throw new DestinoInvalido('Vincula primero el WhatsApp de la empresa.');
  return destino;
}

/** Lanza si WAHA no confirma el cierre: no se debe decir "desvinculado" con el celular aún conectado. */
export async function desvincularWhatsApp(emisorId: string): Promise<void> {
  if (wahaConfigurado()) await borrarSesion(emisorId);
  await db.query(
    `UPDATE emisores SET whatsapp_numero = NULL, whatsapp_destino = NULL, whatsapp_estado = 'DESCONECTADO', updated_at = NOW() WHERE id = $1`,
    [emisorId]
  );
}

export async function sendWhatsAppAlert(
  tenantId: string,
  userRuc: string,
  message: string,
  type: NotificationType,
): Promise<WhatsAppResultado> {
  const fallo = (motivo: Extract<WhatsAppResultado, { sent: false }>['motivo'], detalle: string): WhatsAppResultado =>
    ({ sent: false, motivo, detalle });
  let reserva: { cuentaId: string; clave: string } | null = null;

  try {
    const emisor = await db.queryOne<any>(
      `SELECT id, whatsapp_numero, whatsapp_estado, whatsapp_destino, notif_generacion,
              whatsapp_notif_documentos, whatsapp_notif_generacion
       FROM emisores WHERE ruc = $1 AND tenant_id = $2 AND activo = true`,
      [userRuc, tenantId]
    );

    const sinVincular = () => fallo('sin-vincular', 'Vincula tu WhatsApp escaneando el código QR para recibir avisos.');
    if (!emisor || ((emisor.whatsapp_estado || 'DESCONECTADO') === 'DESCONECTADO' && !emisor.whatsapp_numero)) {
      return sinVincular();
    }
    // notif_generacion es el interruptor general del canal; whatsapp_notif_* afina por tipo.
    // Vincular lo enciende, así que no cuenta mientras falte confirmar el escaneo del QR.
    if (!emisor.notif_generacion && emisor.whatsapp_estado !== 'VINCULANDO') {
      return fallo('canal-apagado', 'Las notificaciones por WhatsApp están apagadas. Actívalas en Configuración → Notificaciones.');
    }
    const permitido = type === 'documentos' ? emisor.whatsapp_notif_documentos : emisor.whatsapp_notif_generacion;
    if (!(permitido ?? true)) {
      return fallo('preferencia', 'Este tipo de aviso está desactivado en tus preferencias de WhatsApp.');
    }

    // Se consulta la sesión real antes de gastar cupo: pudo cerrarse desde el celular.
    const sesion = await sincronizarWhatsApp(emisor.id);
    if (sesion.estado !== 'CONECTADO') return sinVincular();
    if (!sesion.chatId) return fallo('servicio', 'WhatsApp se está reconectando. Inténtalo en un momento.');

    const destino: string = emisor.whatsapp_destino || sesion.numero;
    const chatId = emisor.whatsapp_destino ? `${emisor.whatsapp_destino.replace('+', '')}@c.us` : sesion.chatId;

    const clave = randomUUID();
    const cuentaId = await reservarConsumoAti(tenantId, "whatsapp", clave);
    if (cuentaId) reserva = { cuentaId, clave };

    await enviarTexto(emisor.id, chatId, message);

    // El mensaje ya salió: un fallo de auditoría no debe contarlo como no enviado.
    await db.query(
      `INSERT INTO auditoria (usuario_email, tenant_id, accion, recurso, descripcion, datos_nuevos, exitoso)
       VALUES ($1, $2, 'WHATSAPP_NOTIFICACION', 'whatsapp', $3, $4, true)`,
      [
        userRuc,
        tenantId,
        `Notificación automática enviada a ${destino}`,
        JSON.stringify({ recipient: destino, type }),
      ]
    ).catch((error) => console.error('[WhatsApp Service] No se pudo auditar el envío:', error));

    return { sent: true };
  } catch (error) {
    if (error instanceof CupoAtiAgotado) return fallo('cupo', error.message);
    console.error('[WhatsApp Service] No se envió el mensaje:', error);
    if (reserva) {
      await liberarNotificacionAti(reserva.cuentaId, reserva.clave)
        .catch((e) => console.error('[WhatsApp Service] No se pudo liberar el cupo:', e));
    }
    return fallo('servicio', 'El servicio de WhatsApp no está disponible. Inténtalo más tarde.');
  }
}

/** Avisa el final de una descarga de comprobantes del SRI. Nunca lanza: no debe alterar el trabajo. */
export async function avisarDescargaSri(jobId: string | number, exito: boolean): Promise<void> {
  try {
    const job = await db.queryOne<any>(
      'SELECT tenant_id, ruc, mes, anio, action_type FROM scraping_jobs WHERE id = $1',
      [jobId]
    );
    if (!job?.tenant_id || !job.ruc) return;
    if (!String(job.action_type || 'DOWNLOAD_RECEIVED').startsWith('DOWNLOAD_')) return;
    const periodo = job.mes && job.anio ? ` del período ${job.mes}/${job.anio}` : '';
    await sendWhatsAppAlert(
      job.tenant_id,
      job.ruc,
      exito
        ? `*Descarga del SRI completada*\nTus comprobantes${periodo} ya están en Documentos.`
        : `*No se completó la descarga del SRI*\nHubo un problema con los comprobantes${periodo}. Revisa Documentos para reintentar.`,
      'documentos'
    );
  } catch (error) {
    console.error(`[WhatsApp Service] No se pudo avisar la descarga ${jobId}:`, error);
  }
}
