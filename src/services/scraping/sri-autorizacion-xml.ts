/**
 * Obtiene el XML autorizado de un comprobante por su clave de acceso usando el
 * web service público AutorizacionComprobantesOffline del SRI.
 *
 * IMPORTANTE: el SRI bloquea la IP del servidor de EXA-ATI (portal y SOAP). Este
 * módulo debe ejecutarse del lado del conector local (IP del cliente en Ecuador).
 * No depende de la BD ni de librerías SOAP: solo `fetch`, para viajar en el ZIP
 * del conector sin dependencias extra.
 */

const ENDPOINTS: Record<'1' | '2', string> = {
  '1': 'https://celcer.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline',
  '2': 'https://cel.sri.gob.ec/comprobantes-electronicos-ws/AutorizacionComprobantesOffline',
};

export type AutorizacionXmlResult =
  | { ok: true; clave: string; xml: string }
  | { ok: false; clave: string; reason: 'no_autorizado' | 'sin_respuesta' | 'red'; detail: string };

export function buildAutorizacionEnvelope(clave: string): string {
  return (
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" ' +
    'xmlns:ec="http://ec.gob.sri.ws.autorizacion"><soapenv:Header/><soapenv:Body>' +
    `<ec:autorizacionComprobante><claveAccesoComprobante>${clave}</claveAccesoComprobante>` +
    '</ec:autorizacionComprobante></soapenv:Body></soapenv:Envelope>'
  );
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<(?:\\w+:)?${name}[^>]*>([\\s\\S]*?)</(?:\\w+:)?${name}>`));
  return m ? m[1] : null;
}

function unwrap(raw: string): string {
  const cdata = raw.match(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/);
  return (cdata ? cdata[1] : decodeEntities(raw)).trim();
}

/**
 * Extrae la autorización AUTORIZADA de la respuesta SOAP y la devuelve con el mismo
 * formato `<autorizacion>` que entrega el portal (lo acepta parseXmlComprobante).
 */
export function parseAutorizacionResponse(soapXml: string, clave: string): AutorizacionXmlResult {
  const blocks = [...soapXml.matchAll(/<(?:\w+:)?autorizacion>([\s\S]*?)<\/(?:\w+:)?autorizacion>/g)].map((m) => m[1]);
  if (blocks.length === 0) {
    return { ok: false, clave, reason: 'sin_respuesta', detail: 'El SRI no devolvió autorizaciones para la clave' };
  }
  const autorizada = blocks.find((b) => (tag(b, 'estado') || '').trim().toUpperCase() === 'AUTORIZADO');
  if (!autorizada) {
    const estado = (tag(blocks[0], 'estado') || 'desconocido').trim();
    return { ok: false, clave, reason: 'no_autorizado', detail: `Estado SRI: ${estado}` };
  }
  const comprobanteRaw = tag(autorizada, 'comprobante');
  const comprobante = comprobanteRaw ? unwrap(comprobanteRaw) : '';
  if (!comprobante.includes(clave)) {
    return { ok: false, clave, reason: 'sin_respuesta', detail: 'El XML devuelto no contiene la clave consultada' };
  }
  const numero = (tag(autorizada, 'numeroAutorizacion') || clave).trim();
  const fecha = (tag(autorizada, 'fechaAutorizacion') || '').trim();
  const ambiente = (tag(autorizada, 'ambiente') || '').trim();
  const cuerpo = comprobante.replace(/\]\]>/g, ']]]]><![CDATA[>');
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<autorizacion>' +
    '<estado>AUTORIZADO</estado>' +
    `<numeroAutorizacion>${numero}</numeroAutorizacion>` +
    `<fechaAutorizacion>${fecha}</fechaAutorizacion>` +
    `<ambiente>${ambiente}</ambiente>` +
    `<comprobante><![CDATA[${cuerpo}]]></comprobante>` +
    '</autorizacion>';
  return { ok: true, clave, xml };
}

export async function fetchAutorizacionXml(
  clave: string,
  opts: { timeoutMs?: number; retries?: number; fetchImpl?: typeof fetch } = {},
): Promise<AutorizacionXmlResult> {
  if (!/^\d{49}$/.test(clave)) {
    return { ok: false, clave, reason: 'sin_respuesta', detail: 'Clave de acceso inválida' };
  }
  const ambiente = clave.charAt(23) === '1' ? '1' : '2';
  const doFetch = opts.fetchImpl ?? fetch;
  const retries = Math.max(1, opts.retries ?? 2);
  let lastError = '';
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await doFetch(ENDPOINTS[ambiente], {
        method: 'POST',
        headers: { 'content-type': 'text/xml; charset=utf-8', soapaction: '' },
        body: buildAutorizacionEnvelope(clave),
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = parseAutorizacionResponse(text, clave);
      // "sin_respuesta" a veces es transitorio en el SRI: reintentar; "no_autorizado" es definitivo.
      if (parsed.ok || parsed.reason === 'no_autorizado' || attempt === retries) return parsed;
      lastError = parsed.detail;
    } catch (error: any) {
      lastError = String(error?.message || error);
      if (attempt === retries) return { ok: false, clave, reason: 'red', detail: lastError };
    }
    await new Promise((r) => setTimeout(r, 1_000 * attempt));
  }
  return { ok: false, clave, reason: 'red', detail: lastError };
}

/**
 * Descarga varias claves con concurrencia limitada. Corta (circuit breaker) si las
 * primeras consultas fallan por red: probablemente el SOAP no es alcanzable desde
 * esta IP y conviene volver al portal sin perder tiempo en timeouts.
 */
export async function fetchAutorizacionXmls(
  claves: string[],
  opts: {
    concurrency?: number;
    timeoutMs?: number;
    retries?: number;
    fetchImpl?: typeof fetch;
    onResult?: (r: AutorizacionXmlResult) => Promise<void> | void;
  } = {},
): Promise<{ results: AutorizacionXmlResult[]; unreachable: boolean }> {
  const concurrency = Math.max(1, Math.min(10, opts.concurrency ?? 4));
  const results: AutorizacionXmlResult[] = [];
  let next = 0;
  let consecutiveNetworkFailures = 0;
  let anySuccess = false;
  let unreachable = false;

  const worker = async () => {
    while (!unreachable && next < claves.length) {
      const clave = claves[next++];
      const r = await fetchAutorizacionXml(clave, opts);
      if (r.ok || r.reason !== 'red') {
        consecutiveNetworkFailures = 0;
        if (r.ok) anySuccess = true;
      } else {
        consecutiveNetworkFailures++;
        if (!anySuccess && consecutiveNetworkFailures >= 3) unreachable = true;
      }
      results.push(r);
      await opts.onResult?.(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, claves.length) }, worker));
  return { results, unreachable };
}
