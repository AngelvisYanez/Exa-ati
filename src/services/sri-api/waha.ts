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

export async function enviarTexto(emisorId: string, chatId: string, text: string): Promise<void> {
  await pedir('POST', '/api/sendText', { session: nombreSesion(emisorId), chatId, text }, 20_000);
}
