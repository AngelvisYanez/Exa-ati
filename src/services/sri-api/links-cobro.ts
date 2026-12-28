/**
 * Links de cobro para clientes (migración 028). El dinero entra a la cuenta BENDO de la
 * propia empresa, nunca a la de la plataforma.
 *
 * BENDO cobra en el momento y ATI no puede deshacerlo. Por eso:
 * - cada link tiene como máximo una página de pago abierta, que acepta un solo pago y vence pronto;
 * - un pago recibido siempre se registra o queda por verificar, aunque el link se haya anulado;
 * - el aviso de BENDO no trae firma: el pago se confirma siempre consultando su API.
 */
import { randomBytes, randomUUID } from 'crypto';
import { rateLimit } from '@/lib/rate-limit';
import {
  bendoConfigComercio, bendoLinkConfirmsPaid, bendoLinkTotalCents, createBendoPaymentLink, getBendoAccessToken, getBendoPaymentLink, getBendoPointOfSale, type BendoConfig,
} from '@/services/billing/bendo';
import { hoyEcuador } from './assistant-insights';
import { CatalogoInvalido, CatalogoSinMigrar } from './catalogo-productos';
import { aplicarPagoCobrar } from './cuentas';
import { db } from './db';
import { encryption } from './encryption';
import { esUuid, exigirTexto, leerMonto } from './operacion-diaria';
import { ejecutar } from './sql-tx';

const REINTENTO_MS = 60_000;
const DIAS_VIGENCIA = 7;
const DIAS_MAX = 90;
const MAX_LISTADO = 20;
/** Vida de la página de pago de BENDO. Corta, porque una vez abierta no se puede retirar. */
const MINUTOS_CHECKOUT = 30;
/** Margen para un pago que empezó justo antes de vencer, y para una creación interrumpida. */
const MARGEN_MS = 2 * 60_000;
/** Lo que una pantalla espera a BENDO antes de mostrar lo que ya se sabe. */
const ESPERA_PANTALLA_MS = 6_000;
const SIN_RESOLVER = "('PREPARANDO', 'ABIERTO', 'POR_VERIFICAR')";

let disponible = false;
let revisadoEn = 0;

export async function linksDisponibles(): Promise<boolean> {
  if (disponible) return true;
  if (Date.now() - revisadoEn < REINTENTO_MS) return false;
  const fila = await db.queryOne<{ tablas: string | number }>(
    `SELECT COUNT(*) AS tablas FROM information_schema.tables
     WHERE table_schema = ${process.env.DATABASE_URL ? 'current_schema()' : 'DATABASE()'}
       AND table_name IN ('pasarela_cobro', 'cobro_links', 'cobro_intentos')`,
  );
  revisadoEn = Date.now();
  disponible = Number(fila?.tablas) === 3;
  return disponible;
}

async function exigirLinks() {
  if (!await linksDisponibles()) throw new CatalogoSinMigrar('028_compras_foto_links_cobro');
}

/** Sale de la configuración: el encabezado Host lo controla quien hace la petición. */
export function urlPublica(): string {
  const url = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+$/.test(url)) throw new CatalogoInvalido('Falta configurar la dirección pública de ATI (NEXT_PUBLIC_APP_URL).', 503);
  return url;
}

const iso = (value: string | Date) => new Date(value).toISOString();
const hora = (value: string | Date) => new Date(value).toLocaleTimeString('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', hour12: false });
const anotar = (paso: string, error: unknown) => console.error('[Link de cobro]', paso, error instanceof Error ? error.message : error);

// ── Cuenta BENDO de la empresa ───────────────────────────────────────────────

const comercio = (clientId: string, clientSecret: string, pointOfSale: string) => bendoConfigComercio({ clientId, clientSecret, pointOfSale, webhookSecret: '' });

export type Pasarela = { configurada: boolean; clientId: string | null; pruebas: boolean };

export async function obtenerPasarela(tenantId: string): Promise<Pasarela> {
  await exigirLinks();
  const fila = await db.queryOne<{ client_id: string }>('SELECT client_id FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
  return { configurada: Boolean(fila), clientId: fila?.client_id ?? null, pruebas: comercio('', '', '').isSandbox };
}

/** Con otro comercio ya no se podría consultar un pago abierto en el anterior. */
async function exigirSinPagosAbiertos(tenantId: string) {
  await revisarAbiertos('i.tenant_id = $1', [tenantId]);
  const abierto = await db.queryOne(`SELECT id FROM cobro_intentos WHERE tenant_id = $1 AND estado IN ${SIN_RESOLVER} LIMIT 1`, [tenantId]);
  if (abierto) throw new CatalogoInvalido('Hay un pago abierto o por verificar con la cuenta actual. Resuélvelo antes de cambiarla.', 409);
}

export async function guardarPasarela(tenantId: string, usuarioId: string, body: Record<string, unknown>): Promise<void> {
  await exigirLinks();
  const clientId = exigirTexto(body.clientId, 200, 'Escribe el Client ID de BENDO.');
  const clientSecret = typeof body.clientSecret === 'string' ? body.clientSecret.trim() : '';
  if (!clientSecret || clientSecret.length > 1000 || /\s/.test(clientSecret)) throw new CatalogoInvalido('Pega el Client Secret completo de BENDO.');
  // El mismo comercio puede renovar su secreto aunque tenga pagos abiertos.
  const actual = await obtenerPasarela(tenantId);
  if (actual.configurada && actual.clientId !== clientId) await exigirSinPagosAbiertos(tenantId);

  const cuenta = comercio(clientId, clientSecret, '');
  let puntoVenta: string;
  try {
    puntoVenta = await getBendoPointOfSale(cuenta, await getBendoAccessToken(cuenta));
  } catch (error) {
    anotar('conectar', error);
    throw new CatalogoInvalido('BENDO no aceptó estas credenciales o no respondió. Revísalas y vuelve a intentarlo.', 422);
  }
  const secreto = await encryption.encrypt(clientSecret);
  await db.transaction(async (tx) => {
    await ejecutar(tx, 'DELETE FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
    await ejecutar(tx, 'INSERT INTO pasarela_cobro (tenant_id, client_id, secreto_cifrado, punto_venta, usuario_id, updated_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [tenantId, clientId, secreto, puntoVenta, usuarioId, new Date()]);
  });
}

export async function quitarPasarela(tenantId: string): Promise<void> {
  await exigirLinks();
  await exigirSinPagosAbiertos(tenantId);
  await db.query('DELETE FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
}

async function cuentaBendo(tenantId: string): Promise<BendoConfig | null> {
  const fila = await db.queryOne<{ client_id: string; secreto_cifrado: string; punto_venta: string }>('SELECT client_id, secreto_cifrado, punto_venta FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
  return fila && comercio(fila.client_id, await encryption.decrypt(fila.secreto_cifrado), fila.punto_venta);
}

// ── Estado de los pagos ──────────────────────────────────────────────────────

type EstadoIntento = 'PREPARANDO' | 'ABIERTO' | 'PAGADO' | 'CERRADO' | 'POR_VERIFICAR' | 'DESCARTADO';
type FilaIntento = {
  id: string; tenant_id: string; link_id: string; bendo_link_id: string | null; checkout_url: string | null; vence_en: string | Date; created_at: string | Date;
  estado: EstadoIntento; detalle: string | null; cuenta_id: string; monto: string | number;
};
export type Resultado = { estado: EstadoIntento; mensaje: string };

const buscarIntentos = (condicion: string, params: unknown[]) => db.queryAll<FilaIntento>(
  `SELECT i.id, i.tenant_id, i.link_id, i.bendo_link_id, i.checkout_url, i.vence_en, i.created_at, i.estado, i.detalle, l.cuenta_id, l.monto
   FROM cobro_intentos i JOIN cobro_links l ON l.id = i.link_id WHERE ${condicion} ORDER BY i.created_at DESC`, params);

const vencido = (i: Pick<FilaIntento, 'vence_en'>) => Date.now() > new Date(i.vence_en).getTime() + MARGEN_MS;

async function cambiar(id: string, estado: EstadoIntento, mensaje: string, transaccion: string | null = null): Promise<Resultado> {
  await db.query(`UPDATE cobro_intentos SET estado = $1, detalle = $2, transaccion = COALESCE($3, transaccion), updated_at = $4 WHERE id = $5 AND estado NOT IN ('PAGADO', 'DESCARTADO')`,
    [estado, mensaje.slice(0, 300), transaccion, new Date(), id]);
  return { estado, mensaje };
}

/** Pregunta a BENDO por el pago y lo registra si se cobró. Se puede repetir sin duplicar el cobro. */
async function revisar(i: FilaIntento): Promise<Resultado> {
  if (i.estado === 'PAGADO') return { estado: 'PAGADO', mensaje: 'Este pago ya está registrado.' };
  if (i.estado === 'DESCARTADO') return { estado: 'DESCARTADO', mensaje: 'La empresa descartó este pago.' };
  if (!i.bendo_link_id) {
    // Nadie recibió la dirección de esta página de pago: no pudo cobrarse.
    if (i.estado === 'PREPARANDO' && Date.now() - new Date(i.created_at).getTime() > MARGEN_MS) return cambiar(i.id, 'CERRADO', 'No se pudo abrir la página de pago.');
    return { estado: i.estado, mensaje: i.detalle ?? 'La página de pago se está abriendo.' };
  }
  const sinRespuesta = { estado: i.estado, mensaje: 'BENDO no respondió. Vuelve a verificarlo en unos minutos.' };
  let link: Record<string, unknown>;
  try {
    const cuenta = await cuentaBendo(i.tenant_id);
    if (!cuenta) return sinRespuesta;
    link = await getBendoPaymentLink(i.bendo_link_id, cuenta);
  } catch (error) {
    anotar(`consultar ${i.id}`, error);
    return sinRespuesta;
  }
  const pago = bendoLinkConfirmsPaid(link);
  if (!pago.pagado) {
    if (i.estado === 'ABIERTO' && vencido(i)) return cambiar(i.id, 'CERRADO', 'El cliente no completó el pago.');
    return { estado: i.estado, mensaje: i.estado === 'POR_VERIFICAR' ? i.detalle ?? '' : 'BENDO todavía no registra el pago.' };
  }
  const centavos = bendoLinkTotalCents(link);
  if (centavos !== null && centavos !== Math.round(Number(i.monto) * 100)) {
    return cambiar(i.id, 'POR_VERIFICAR', 'BENDO cobró un monto distinto al del link. Revísalo en tu cuenta de BENDO.', pago.transactionId);
  }

  try {
    const registrado = await db.transaction(async (tx) => {
      const [actual] = await ejecutar<{ estado: EstadoIntento }>(tx, 'SELECT estado FROM cobro_intentos WHERE id = $1 FOR UPDATE', [i.id]);
      if (actual.estado === 'PAGADO' || actual.estado === 'DESCARTADO') return actual.estado;
      const ahora = new Date();
      await aplicarPagoCobrar(tx, i.tenant_id, i.cuenta_id, {
        fecha: hoyEcuador(), monto: Number(i.monto), metodoPago: 'BENDO', referencia: pago.transactionId.slice(0, 100),
        notas: `Link de cobro. Autorización ${pago.authorizationCode || 'sin código'}.`,
      }, { exacto: true });
      await ejecutar(tx, "UPDATE cobro_intentos SET estado = 'PAGADO', transaccion = $1, autorizacion = $2, detalle = NULL, updated_at = $3 WHERE id = $4",
        [pago.transactionId.slice(0, 120), pago.authorizationCode.slice(0, 120) || null, ahora, i.id]);
      await ejecutar(tx, "UPDATE cobro_links SET estado = 'PAGADO', pagado_en = $1 WHERE id = $2", [ahora, i.link_id]);
      return 'PAGADO' as const;
    });
    return { estado: registrado, mensaje: registrado === 'PAGADO' ? 'Pago confirmado y registrado en la cuenta.' : 'La empresa descartó este pago.' };
  } catch (error) {
    anotar(`registrar ${i.id}`, error);
    return cambiar(i.id, 'POR_VERIFICAR', 'BENDO cobró el pago, pero la cuenta cambió y no se pudo registrar. Revisa el saldo o devuelve el dinero desde BENDO.', pago.transactionId);
  }
}

async function revisarAbiertos(condicion: string, params: unknown[]) {
  const abiertos = await buscarIntentos(`${condicion} AND i.estado IN ${SIN_RESOLVER}`, params);
  await Promise.all(abiertos.map(revisar));
}

/** Para pantallas: si BENDO tarda, se muestra lo que ya se sabe y la consulta termina sola. */
async function revisarSinDemorar(condicion: string, params: unknown[]) {
  let reloj: NodeJS.Timeout | undefined;
  await Promise.race([
    revisarAbiertos(condicion, params).catch((error: unknown) => anotar('revisar', error)),
    new Promise<void>((listo) => { reloj = setTimeout(listo, ESPERA_PANTALLA_MS); }),
  ]);
  clearTimeout(reloj);
}

// ── Links ────────────────────────────────────────────────────────────────────

export type LinkCobro = {
  id: string; url: string; monto: number; estado: 'ACTIVO' | 'PAGADO' | 'ANULADO' | 'VENCIDO'; venceEn: string; creadoEn: string;
  /** Hora hasta la que el cliente puede pagar en la página de BENDO que ya abrió. */
  abiertoHasta: string | null;
  /** Dinero que BENDO cobró y no se pudo anotar en la cuenta. */
  porVerificar: string | null;
};
type FilaLink = { id: string; token: string; monto: string | number; estado: string; vence_en: string | Date; created_at: string | Date };

export async function crearLink(tenantId: string, usuarioId: string, cuentaId: unknown, body: Record<string, unknown>): Promise<{ id: string; url: string; monto: number; venceEn: string }> {
  await exigirLinks();
  const base = urlPublica();
  if (!esUuid(cuentaId)) throw new CatalogoInvalido('Cuenta no encontrada.', 404);
  const dias = body.dias ?? DIAS_VIGENCIA;
  if (typeof dias !== 'number' || !Number.isInteger(dias) || dias < 1 || dias > DIAS_MAX) throw new CatalogoInvalido(`La vigencia debe ser de 1 a ${DIAS_MAX} días.`);
  if (!(await obtenerPasarela(tenantId)).configurada) throw new CatalogoInvalido('Conecta la cuenta BENDO de tu empresa en Cuentas por cobrar → Link de cobro.', 409);
  await revisarAbiertos('i.tenant_id = $1 AND l.cuenta_id = $2', [tenantId, cuentaId]);

  const link = { id: randomUUID(), token: randomBytes(24).toString('hex'), venceEn: new Date(Date.now() + dias * 86_400_000) };
  const monto = await db.transaction(async (tx) => {
    const [cuenta] = await ejecutar<{ estado: string; saldo_pendiente: string | number }>(tx,
      'SELECT estado, saldo_pendiente FROM cuentas_por_cobrar WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, cuentaId]);
    if (!cuenta) throw new CatalogoInvalido('Cuenta no encontrada.', 404);
    const saldo = Number(cuenta.saldo_pendiente);
    if (['PAGADO', 'ANULADO'].includes(cuenta.estado) || !(saldo > 0)) throw new CatalogoInvalido('Esta cuenta no tiene saldo por cobrar.', 409);
    const valor = leerMonto(body.monto ?? saldo, 'El monto');
    if (valor > saldo + 0.004) throw new CatalogoInvalido('El monto supera el saldo pendiente de la cuenta.');
    const [abierto] = await ejecutar<{ estado: EstadoIntento; vence_en: string | Date }>(tx, `SELECT i.estado, i.vence_en FROM cobro_intentos i JOIN cobro_links l ON l.id = i.link_id
      WHERE l.tenant_id = $1 AND l.cuenta_id = $2 AND i.estado IN ${SIN_RESOLVER} LIMIT 1`, [tenantId, cuentaId]);
    if (abierto) {
      throw new CatalogoInvalido(abierto.estado === 'POR_VERIFICAR' ? 'Esta cuenta tiene un pago por verificar. Resuélvelo antes de crear otro link.'
        : `Tu cliente tiene abierta la página de pago. Podrás crear otro link después de las ${hora(new Date(new Date(abierto.vence_en).getTime() + MARGEN_MS))} si no paga.`, 409);
    }
    // Un solo link vigente por cuenta: así el cliente no paga dos veces con uno viejo.
    await ejecutar(tx, "UPDATE cobro_links SET estado = 'ANULADO' WHERE tenant_id = $1 AND cuenta_id = $2 AND estado = 'ACTIVO'", [tenantId, cuentaId]);
    await ejecutar(tx, `INSERT INTO cobro_links (id, tenant_id, cuenta_id, token, monto, estado, vence_en, usuario_id, created_at) VALUES ($1,$2,$3,$4,$5,'ACTIVO',$6,$7,$8)`,
      [link.id, tenantId, cuentaId, link.token, valor, link.venceEn, usuarioId, new Date()]);
    return valor;
  });
  return { id: link.id, url: `${base}/pagar/${link.token}`, monto, venceEn: link.venceEn.toISOString() };
}

export async function listarLinks(tenantId: string, cuentaId: string): Promise<LinkCobro[]> {
  await exigirLinks();
  if (!esUuid(cuentaId)) throw new CatalogoInvalido('Cuenta no encontrada.', 404);
  const base = urlPublica();
  await revisarSinDemorar('i.tenant_id = $1 AND l.cuenta_id = $2', [tenantId, cuentaId]);
  const [links, abiertos] = await Promise.all([
    db.queryAll<FilaLink>(`SELECT id, token, monto, estado, vence_en, created_at FROM cobro_links WHERE tenant_id = $1 AND cuenta_id = $2 ORDER BY created_at DESC LIMIT ${MAX_LISTADO}`, [tenantId, cuentaId]),
    buscarIntentos(`i.tenant_id = $1 AND l.cuenta_id = $2 AND i.estado IN ${SIN_RESOLVER}`, [tenantId, cuentaId]),
  ]);
  return links.map((l) => {
    const pago = abiertos.find((i) => i.link_id === l.id);
    return {
      id: l.id, url: `${base}/pagar/${l.token}`, monto: Number(l.monto), venceEn: iso(l.vence_en), creadoEn: iso(l.created_at),
      estado: l.estado === 'ACTIVO' && new Date(l.vence_en) <= new Date() ? 'VENCIDO' : l.estado as LinkCobro['estado'],
      abiertoHasta: pago && pago.estado !== 'POR_VERIFICAR' ? iso(pago.vence_en) : null,
      porVerificar: pago?.estado === 'POR_VERIFICAR' ? pago.detalle ?? 'Revisa este pago en tu cuenta de BENDO.' : null,
    };
  });
}

/** Devuelve un aviso si el cliente todavía puede pagar en una página ya abierta. */
export async function anularLink(tenantId: string, linkId: string): Promise<string | null> {
  await exigirLinks();
  if (!esUuid(linkId)) throw new CatalogoInvalido('Link no encontrado.', 404);
  await db.transaction(async (tx) => {
    const [link] = await ejecutar<{ estado: string }>(tx, 'SELECT estado FROM cobro_links WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, linkId]);
    if (!link) throw new CatalogoInvalido('Link no encontrado.', 404);
    if (link.estado === 'PAGADO') throw new CatalogoInvalido('Este link ya se pagó.', 409);
    await ejecutar(tx, "UPDATE cobro_links SET estado = 'ANULADO' WHERE id = $1", [linkId]);
  });
  const [abierto] = await buscarIntentos("i.link_id = $1 AND i.estado = 'ABIERTO'", [linkId]);
  return abierto && new Date(abierto.vence_en) > new Date()
    ? `Tu cliente ya abrió la página de pago y puede pagar hasta las ${hora(abierto.vence_en)}. Si paga, se registrará en la cuenta.` : null;
}

/** La empresa pregunta a BENDO por el último pago abierto del link. */
export async function verificarLink(tenantId: string, linkId: string): Promise<Resultado> {
  await exigirLinks();
  if (!esUuid(linkId)) throw new CatalogoInvalido('Link no encontrado.', 404);
  const [intento] = await buscarIntentos(`i.tenant_id = $1 AND i.link_id = $2 AND i.estado IN ${SIN_RESOLVER}`, [tenantId, linkId]);
  if (!intento) throw new CatalogoInvalido('Este link no tiene pagos por verificar.', 409);
  return revisar(intento);
}

/** Cierra un pago en duda ya resuelto en BENDO. No registra ningún cobro. */
export async function descartarDuda(tenantId: string, linkId: string): Promise<void> {
  await exigirLinks();
  if (!esUuid(linkId)) throw new CatalogoInvalido('Link no encontrado.', 404);
  const [intento] = await buscarIntentos(`i.tenant_id = $1 AND i.link_id = $2 AND i.estado IN ${SIN_RESOLVER}`, [tenantId, linkId]);
  if (!intento || (intento.estado !== 'POR_VERIFICAR' && !vencido(intento))) throw new CatalogoInvalido('Solo se descarta un pago por verificar o una página de pago vencida.', 409);
  await cambiar(intento.id, 'DESCARTADO', 'Descartado por la empresa después de revisarlo en BENDO.');
}

// ── Lado del cliente (sin sesión) ────────────────────────────────────────────

type FilaPublica = {
  id: string; tenant_id: string; cuenta_id: string; token: string; monto: string | number; estado: string; vence_en: string | Date;
  empresa: string; empresa_activa: boolean | number; numero_documento: string | null; cuenta_estado: string | null; saldo_pendiente: string | number | null; pago: EstadoIntento | null;
};
export type EstadoPublico = 'DISPONIBLE' | 'ABIERTO' | 'PAGADO' | 'VERIFICANDO' | 'NO_DISPONIBLE';
export type LinkPublico = { empresa: string; documento: string | null; monto: number; estado: EstadoPublico; pruebas: boolean };

const esToken = (valor: string) => /^[0-9a-f]{48}$/.test(valor);

const buscarPublico = (token: string) => esToken(token) ? db.queryOne<FilaPublica>(
  `SELECT l.id, l.tenant_id, l.cuenta_id, l.token, l.monto, l.estado, l.vence_en, t.nombre AS empresa, t.activo AS empresa_activa,
          c.numero_documento, c.estado AS cuenta_estado, c.saldo_pendiente,
          (SELECT i.estado FROM cobro_intentos i WHERE i.link_id = l.id AND i.estado IN ${SIN_RESOLVER} ORDER BY i.created_at DESC LIMIT 1) AS pago
   FROM cobro_links l JOIN tenants t ON t.id = l.tenant_id
   LEFT JOIN cuentas_por_cobrar c ON c.id = l.cuenta_id AND c.tenant_id = l.tenant_id
   WHERE l.token = $1`, [token]) : null;

function estadoPublico(l: FilaPublica): EstadoPublico {
  if (l.estado === 'PAGADO') return 'PAGADO';
  if (l.pago === 'POR_VERIFICAR') return 'VERIFICANDO';
  const cobrable = l.estado === 'ACTIVO' && new Date(l.vence_en) > new Date() && Boolean(l.empresa_activa)
    && l.cuenta_estado !== null && !['PAGADO', 'ANULADO'].includes(l.cuenta_estado) && Number(l.saldo_pendiente) + 0.004 >= Number(l.monto);
  if (!cobrable) return 'NO_DISPONIBLE';
  return l.pago === 'ABIERTO' ? 'ABIERTO' : 'DISPONIBLE';
}

/** Solo lo necesario para reconocer el cobro: ni nombre ni identificación del cliente. */
export async function verLinkPublico(token: string): Promise<LinkPublico | null> {
  if (!await linksDisponibles()) return null;
  let l = await buscarPublico(token);
  if (l?.pago && l.estado !== 'PAGADO' && rateLimit(`bendo:${l.id}`, { limit: 10, windowMs: 60_000 }).ok) {
    await revisarSinDemorar('i.link_id = $1', [l.id]);
    l = await buscarPublico(token);
  }
  return l && { empresa: l.empresa, documento: l.numero_documento, monto: Number(l.monto), estado: estadoPublico(l), pruebas: comercio('', '', '').isSandbox };
}

const ESPERA = 'La página de pago anterior se está cerrando. Espera unos minutos.';

/** Abre la página de pago de BENDO, o la misma si ya había una. Devuelve su dirección. */
export async function iniciarPago(token: string): Promise<string> {
  await exigirLinks();
  let l = await buscarPublico(token);
  if (l?.pago) {
    await revisarSinDemorar('i.link_id = $1', [l.id]);
    l = await buscarPublico(token);
  }
  if (!l || !['DISPONIBLE', 'ABIERTO'].includes(estadoPublico(l))) throw new CatalogoInvalido('Este link ya no está disponible.', 409);
  const datos = l;
  const cuenta = await cuentaBendo(datos.tenant_id);
  if (!cuenta) throw new CatalogoInvalido('La empresa no tiene activos los pagos en línea.', 409);
  const base = urlPublica();
  const nuevo = { id: randomUUID(), aviso: randomBytes(24).toString('hex') };

  const abierta = await db.transaction(async (tx) => {
    // Mismo orden que crearLink (cuenta y luego link): dos clics a la vez no abren dos páginas.
    await ejecutar(tx, 'SELECT id FROM cuentas_por_cobrar WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [datos.tenant_id, datos.cuenta_id]);
    const [link] = await ejecutar<{ estado: string }>(tx, 'SELECT estado FROM cobro_links WHERE id = $1 FOR UPDATE', [datos.id]);
    if (link?.estado !== 'ACTIVO') throw new CatalogoInvalido('Este link ya no está disponible.', 409);
    const [previa] = await ejecutar<Pick<FilaIntento, 'estado' | 'checkout_url' | 'vence_en'>>(tx,
      `SELECT estado, checkout_url, vence_en FROM cobro_intentos WHERE link_id = $1 AND estado IN ${SIN_RESOLVER} LIMIT 1`, [datos.id]);
    if (previa) {
      if (previa.estado === 'ABIERTO' && previa.checkout_url && new Date(previa.vence_en) > new Date()) return previa.checkout_url;
      throw new CatalogoInvalido(ESPERA, 429);
    }
    const ahora = new Date();
    await ejecutar(tx, `INSERT INTO cobro_intentos (id, tenant_id, link_id, aviso, vence_en, estado, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,'PREPARANDO',$6,$7)`,
      [nuevo.id, datos.tenant_id, datos.id, nuevo.aviso, new Date(ahora.getTime() + MINUTOS_CHECKOUT * 60_000), ahora, ahora]);
    return null;
  });
  if (abierta) return abierta;

  try {
    const { paymentLinkId, checkoutUrl } = await createBendoPaymentLink({
      pagoId: nuevo.id, appUrl: base, subtotalCentavos: Math.round(Number(datos.monto) * 100), ivaCentavos: 0, minutos: MINUTOS_CHECKOUT,
      descripcion: `Pago ${datos.numero_documento ?? ''} a ${datos.empresa}`.replace(/\s+/g, ' ').slice(0, 100),
      webhookUrl: `${base}/api/pagos/aviso/${nuevo.aviso}`,
    }, cuenta);
    // Se cuenta desde ahora: la página de BENDO empezó a correr al crearse.
    const ahora = new Date();
    await db.query("UPDATE cobro_intentos SET estado = 'ABIERTO', bendo_link_id = $1, checkout_url = $2, vence_en = $3, updated_at = $4 WHERE id = $5",
      [paymentLinkId, checkoutUrl, new Date(ahora.getTime() + MINUTOS_CHECKOUT * 60_000), ahora, nuevo.id]);
    return checkoutUrl;
  } catch (error) {
    await cambiar(nuevo.id, 'CERRADO', 'No se pudo abrir la página de pago.').catch((e: unknown) => anotar('cerrar', e));
    throw error;
  }
}

/** Aviso de BENDO. `null` si no corresponde a ningún pago. */
export async function recibirAviso(aviso: string): Promise<Resultado | null> {
  if (!esToken(aviso) || !await linksDisponibles()) return null;
  const [intento] = await buscarIntentos('i.aviso = $1', [aviso]);
  return intento ? revisar(intento) : null;
}
