/**
 * Cliente mínimo de WAHA (https://waha.devlike.pro). Cada empresa usa su propia sesión,
 * vinculada con el QR que escanea su dueño.
 */
export type SesionWaha = { status: string; me: { id: string } | null };

export class WahaError extends Error {
  constructor(message: string, readonly status: number | null) {
    super(message);
  }
}

export const wahaConfigurado = () => Boolean(process.env.WAHA_URL && process.env.WAHA_API_KEY);

/** El prefijo separa entornos que comparten un mismo WAHA (los id se repiten al copiar la base). */
export const nombreSesion = (emisorId: string) => `${process.env.WAHA_SESSION_PREFIX || 'ati'}_${emisorId}`;

async function pedir(method: string, ruta: string, body?: unknown, timeoutMs = 10_000): Promise<Response> {
  if (!wahaConfigurado()) throw new WahaError('Faltan WAHA_URL o WAHA_API_KEY.', null);
  let respuesta: Response;
  try {
    respuesta = await fetch(`${process.env.WAHA_URL!.replace(/\/+$/, '')}${ruta}`, {
      method,
      headers: {
        Accept: 'application/json',
        'X-Api-Key': process.env.WAHA_API_KEY!,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
  } catch (error) {
    throw new WahaError(`WAHA no responde: ${error instanceof Error ? error.message : error}`, null);
  }
  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '');
    throw new WahaError(`WAHA respondió ${respuesta.status}: ${detalle.slice(0, 200)}`, respuesta.status);
  }
  return respuesta;
}

const ruta = (emisorId: string) => `/api/sessions/${encodeURIComponent(nombreSesion(emisorId))}`;

export async function leerSesion(emisorId: string): Promise<SesionWaha | null> {
  try {
    return await (await pedir('GET', ruta(emisorId))).json();
  } catch (error) {
    if (error instanceof WahaError && error.status === 404) return null;
    throw error;
  }
}

export async function crearSesion(emisorId: string): Promise<void> {
  try {
    await pedir('POST', '/api/sessions', {
      name: nombreSesion(emisorId),
      start: true,
      config: {
        // Solo enviamos avisos: no hace falta procesar los chats del cliente.
        ignore: { status: true, groups: true, channels: true, broadcast: true },
        // En línea, WhatsApp deja de mostrar notificaciones en el celular del cliente.
        noweb: { markOnline: false },
      },
    }, 20_000);
  } catch (error) {
    // Dos clics a la vez: la otra petición ya la creó.
    if (error instanceof WahaError && error.status === 422 && await leerSesion(emisorId)) return;
    throw error;
  }
}

export async function iniciarSesion(emisorId: string): Promise<void> {
  await pedir('POST', `${ruta(emisorId)}/start`, undefined, 20_000);
}

/** Cierra la sesión en el celular y borra sus credenciales de WAHA. */
export async function borrarSesion(emisorId: string): Promise<void> {
  try {
    await pedir('DELETE', ruta(emisorId), undefined, 20_000);
  } catch (error) {
    if (!(error instanceof WahaError && error.status === 404)) throw error;
  }
}

/** QR vigente como data URL, o null si la sesión ya no lo está mostrando. */
export async function leerQr(emisorId: string): Promise<string | null> {
  try {
    const qr = await (await pedir('GET', `/api/${encodeURIComponent(nombreSesion(emisorId))}/auth/qr`)).json();
    return qr?.data ? `data:${qr.mimetype || 'image/png'};base64,${qr.data}` : null;
  } catch (error) {
    if (error instanceof WahaError && error.status === 422) return null;
    throw error;
  }
}

/** Id del chat de un número (solo dígitos), o null si no tiene WhatsApp. La sesión debe estar conectada. */
export async function buscarChat(emisorId: string, digitos: string): Promise<string | null> {
  const consulta = new URLSearchParams({ session: nombreSesion(emisorId), phone: digitos });
  const res = await (await pedir('GET', `/api/contacts/check-exists?${consulta}`)).json();
  return res?.numberExists ? res.chatId || `${digitos}@c.us` : null;
}

/** Grupo o canal al que el número vinculado puede enviar avisos. */
export type ChatDestino = { id: string; nombre: string };

const textoId = (valor: unknown): string | null => {
  if (typeof valor === 'string') return valor;
  const serializado = (valor as { _serialized?: unknown } | null)?._serialized;
  return typeof serializado === 'string' ? serializado : null;
};
const nombreChat = (valor: unknown) => (typeof valor === 'string' ? valor.trim() : '').slice(0, 150);
const porNombre = (a: ChatDestino, b: ChatDestino) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });

/**
 * Grupos donde `miNumero` (solo dígitos) puede escribir. Cada motor de WAHA responde con otra forma:
 * GOWS usa JID/Name/IsAnnounce/Participants y NOWEB o WEBJS usan id/subject/announce/participants.
 * Se omiten las comunidades y los grupos de solo administradores donde no consta como administrador.
 */
export async function listarGrupos(emisorId: string, miNumero: string): Promise<ChatDestino[]> {
  const res = await (await pedir('GET', `/api/${encodeURIComponent(nombreSesion(emisorId))}/groups`, undefined, 30_000)).json();
  const grupos: any[] = Array.isArray(res) ? res : res && typeof res === 'object' ? Object.values(res) : [];
  const esMio = (p: any) => [p?.PhoneNumber, p?.JID, p?.id, p?.phoneNumber]
    .map(textoId).some((id) => id?.match(/^\d+/)?.[0] === miNumero);
  const lista: ChatDestino[] = [];
  for (const g of grupos) {
    const id = textoId(g?.JID ?? g?.id);
    if (!id?.endsWith('@g.us') || g?.IsParent || g?.isCommunity) continue;
    if (g?.IsAnnounce ?? g?.announce) {
      const yo = (g?.Participants ?? g?.participants ?? []).find(esMio);
      const admin = yo && (yo.IsAdmin || yo.IsSuperAdmin || yo.isAdmin || yo.isSuperAdmin || ['admin', 'superadmin'].includes(yo.admin));
      if (!admin) continue;
    }
    lista.push({ id, nombre: nombreChat(g?.Name ?? g?.name ?? g?.subject) || 'Grupo sin nombre' });
  }
  return lista.sort(porNombre);
}

/** Canales donde el número vinculado es propietario o administrador: solo ellos pueden publicar. */
export async function listarCanales(emisorId: string): Promise<ChatDestino[]> {
  let res: unknown;
  try {
    res = await (await pedir('GET', `/api/${encodeURIComponent(nombreSesion(emisorId))}/channels`, undefined, 20_000)).json();
  } catch (error) {
    // Un motor sin canales no debe impedir elegir un grupo; si WAHA no responde, sí se informa.
    if (error instanceof WahaError && error.status !== null) return [];
    throw error;
  }
  const canales: any[] = Array.isArray(res) ? res : [];
  return canales
    .filter((c) => ['OWNER', 'ADMIN'].includes(String(c?.role).toUpperCase()) && textoId(c?.id)?.endsWith('@newsletter'))
    .map((c) => ({ id: textoId(c.id)!, nombre: nombreChat(c.name) || 'Canal sin nombre' }))
    .sort(porNombre);
}

export async function enviarTexto(emisorId: string, chatId: string, text: string): Promise<void> {
  await pedir('POST', '/api/sendText', { session: nombreSesion(emisorId), chatId, text }, 20_000);
}
