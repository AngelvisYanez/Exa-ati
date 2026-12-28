/**
 * Links de cobro para clientes (migración 028). El dinero entra a la cuenta de PayPhone de la
 * propia empresa, nunca a la de la plataforma.
 *
 * PayPhone solo retiene el pago si lo confirmamos en unos minutos; si no, lo devuelve al cliente.
 * Por eso, ante cualquier duda previa (link anulado, saldo cambiado) no se confirma.
 */
import { randomBytes, randomUUID } from 'crypto';
import { confirmarPagoCon, prepararPagoCon, toCentavos, type ConfirmPaymentResult, type CuentaPayphone } from '@/services/billing/payphone';
import { hoyEcuador } from './assistant-insights';
import { CatalogoInvalido, CatalogoSinMigrar } from './catalogo-productos';
import { aplicarPagoCobrar } from './cuentas';
import { db } from './db';
import { encryption } from './encryption';
import { esUuid, exigirTexto, leerMonto } from './operacion-diaria';
import { ejecutar } from './sql-tx';

const API_PAYPHONE = 'https://pay.payphonetodoesposible.com';
const REINTENTO_MS = 60_000;
const DIAS_VIGENCIA = 7;
const DIAS_MAX = 90;
const MAX_LISTADO = 20;
/** Una confirmación que lleva más de esto se interrumpió y se puede retomar. */
const CONFIRMACION_COLGADA_MS = 2 * 60_000;
const SIN_RESOLVER = "('CONFIRMANDO', 'POR_VERIFICAR')";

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
  const url = (process.env.PAYPHONE_APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+$/.test(url)) throw new CatalogoInvalido('Falta configurar la dirección pública de ATI (NEXT_PUBLIC_APP_URL).', 503);
  return url;
}

// ── Cuenta de PayPhone de la empresa ─────────────────────────────────────────

export async function obtenerPasarela(tenantId: string): Promise<{ configurada: boolean; storeId: string | null }> {
  await exigirLinks();
  const fila = await db.queryOne<{ store_id: string }>('SELECT store_id FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
  return { configurada: Boolean(fila), storeId: fila?.store_id ?? null };
}

async function exigirSinPagosEnDuda(tenantId: string) {
  const enDuda = await db.queryOne(`SELECT id FROM cobro_intentos WHERE tenant_id = $1 AND estado IN ${SIN_RESOLVER} LIMIT 1`, [tenantId]);
  if (enDuda) throw new CatalogoInvalido('Hay un pago por verificar con la cuenta actual. Verifícalo antes de cambiarla.', 409);
}

export async function guardarPasarela(tenantId: string, usuarioId: string, body: Record<string, unknown>): Promise<void> {
  await exigirLinks();
  const storeId = exigirTexto(body.storeId, 100, 'Escribe el StoreId de PayPhone.');
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (token.length < 20 || token.length > 4000 || /\s/.test(token)) throw new CatalogoInvalido('Pega el token completo de tu aplicación de PayPhone.');
  await exigirSinPagosEnDuda(tenantId);
  const cifrado = await encryption.encrypt(token);
  await db.transaction(async (tx) => {
    await ejecutar(tx, 'DELETE FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
    await ejecutar(tx, 'INSERT INTO pasarela_cobro (tenant_id, store_id, token_cifrado, usuario_id, updated_at) VALUES ($1,$2,$3,$4,$5)', [tenantId, storeId, cifrado, usuarioId, new Date()]);
  });
}

export async function quitarPasarela(tenantId: string): Promise<void> {
  await exigirLinks();
  await exigirSinPagosEnDuda(tenantId);
  await db.query('DELETE FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
}

async function cuentaPayphone(tenantId: string): Promise<CuentaPayphone | null> {
  const fila = await db.queryOne<{ store_id: string; token_cifrado: string }>('SELECT store_id, token_cifrado FROM pasarela_cobro WHERE tenant_id = $1', [tenantId]);
  return fila && { storeId: fila.store_id, token: await encryption.decrypt(fila.token_cifrado), apiBase: API_PAYPHONE };
}

// ── Links ────────────────────────────────────────────────────────────────────

export type LinkCobro = {
  id: string; url: string; monto: number; estado: 'ACTIVO' | 'PAGADO' | 'ANULADO' | 'VENCIDO'; venceEn: string; creadoEn: string;
  /** Pago que PayPhone no terminó de confirmar o que no se pudo anotar. */
  porVerificar: string | null;
};
type FilaLink = { id: string; token: string; monto: string | number; estado: string; vence_en: string | Date; created_at: string | Date };
const iso = (value: string | Date) => new Date(value).toISOString();

export async function crearLink(tenantId: string, usuarioId: string, cuentaId: unknown, body: Record<string, unknown>): Promise<{ id: string; url: string; monto: number; venceEn: string }> {
  await exigirLinks();
  const base = urlPublica();
  if (!esUuid(cuentaId)) throw new CatalogoInvalido('Cuenta no encontrada.', 404);
  const dias = body.dias ?? DIAS_VIGENCIA;
  if (typeof dias !== 'number' || !Number.isInteger(dias) || dias < 1 || dias > DIAS_MAX) throw new CatalogoInvalido(`La vigencia debe ser de 1 a ${DIAS_MAX} días.`);
  if (!(await obtenerPasarela(tenantId)).configurada) throw new CatalogoInvalido('Conecta la cuenta de PayPhone de tu empresa en Cuentas por cobrar → Link de cobro.', 409);

  const link = { id: randomUUID(), token: randomBytes(24).toString('hex'), venceEn: new Date(Date.now() + dias * 86_400_000) };
  const monto = await db.transaction(async (tx) => {
    const [cuenta] = await ejecutar<{ estado: string; saldo_pendiente: string | number }>(tx,
      'SELECT estado, saldo_pendiente FROM cuentas_por_cobrar WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, cuentaId]);
    if (!cuenta) throw new CatalogoInvalido('Cuenta no encontrada.', 404);
    const saldo = Number(cuenta.saldo_pendiente);
    if (['PAGADO', 'ANULADO'].includes(cuenta.estado) || !(saldo > 0)) throw new CatalogoInvalido('Esta cuenta no tiene saldo por cobrar.', 409);
    const valor = leerMonto(body.monto ?? saldo, 'El monto');
    if (valor > saldo + 0.004) throw new CatalogoInvalido('El monto supera el saldo pendiente de la cuenta.');
    const [enDuda] = await ejecutar(tx, `SELECT i.id FROM cobro_intentos i JOIN cobro_links l ON l.id = i.link_id
      WHERE l.tenant_id = $1 AND l.cuenta_id = $2 AND i.estado IN ${SIN_RESOLVER} LIMIT 1`, [tenantId, cuentaId]);
    if (enDuda) throw new CatalogoInvalido('Esta cuenta tiene un pago por verificar. Verifícalo antes de crear otro link.', 409);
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
  const [links, pendientes] = await Promise.all([
    db.queryAll<FilaLink>(`SELECT id, token, monto, estado, vence_en, created_at FROM cobro_links WHERE tenant_id = $1 AND cuenta_id = $2 ORDER BY created_at DESC LIMIT ${MAX_LISTADO}`, [tenantId, cuentaId]),
    db.queryAll<{ link_id: string; detalle: string | null }>(
      `SELECT i.link_id, i.detalle FROM cobro_intentos i JOIN cobro_links l ON l.id = i.link_id
       WHERE l.tenant_id = $1 AND l.cuenta_id = $2 AND i.estado IN ${SIN_RESOLVER}`, [tenantId, cuentaId]),
  ]);
  return links.map((l) => {
    const duda = pendientes.find((p) => p.link_id === l.id);
    return {
      id: l.id, url: `${base}/pagar/${l.token}`, monto: Number(l.monto), venceEn: iso(l.vence_en), creadoEn: iso(l.created_at),
      estado: l.estado === 'ACTIVO' && new Date(l.vence_en) <= new Date() ? 'VENCIDO' : l.estado as LinkCobro['estado'],
      porVerificar: duda ? duda.detalle ?? 'PayPhone está confirmando este pago.' : null,
    };
  });
}

export async function anularLink(tenantId: string, linkId: string): Promise<void> {
  await exigirLinks();
  if (!esUuid(linkId)) throw new CatalogoInvalido('Link no encontrado.', 404);
  await db.transaction(async (tx) => {
    const [link] = await ejecutar<{ estado: string }>(tx, 'SELECT estado FROM cobro_links WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, linkId]);
    if (!link) throw new CatalogoInvalido('Link no encontrado.', 404);
    if (link.estado === 'PAGADO') throw new CatalogoInvalido('Este link ya se pagó.', 409);
    await ejecutar(tx, "UPDATE cobro_links SET estado = 'ANULADO' WHERE id = $1", [linkId]);
  });
}

// ── Lado del cliente (sin sesión) ────────────────────────────────────────────

type FilaPublica = {
  id: string; tenant_id: string; cuenta_id: string; token: string; monto: string | number; estado: string; vence_en: string | Date;
  empresa: string; empresa_activa: boolean | number; numero_documento: string | null; cuenta_estado: string | null; saldo_pendiente: string | number | null; en_duda: string | number;
};
export type EstadoPublico = 'DISPONIBLE' | 'PAGADO' | 'VERIFICANDO' | 'NO_DISPONIBLE';
export type LinkPublico = { empresa: string; documento: string | null; monto: number; estado: EstadoPublico };

const buscarPublico = (token: string) => /^[0-9a-f]{48}$/.test(token) ? db.queryOne<FilaPublica>(
  `SELECT l.id, l.tenant_id, l.cuenta_id, l.token, l.monto, l.estado, l.vence_en, t.nombre AS empresa, t.activo AS empresa_activa,
          c.numero_documento, c.estado AS cuenta_estado, c.saldo_pendiente,
          (SELECT COUNT(*) FROM cobro_intentos i WHERE i.link_id = l.id AND i.estado IN ${SIN_RESOLVER}) AS en_duda
   FROM cobro_links l JOIN tenants t ON t.id = l.tenant_id
   LEFT JOIN cuentas_por_cobrar c ON c.id = l.cuenta_id AND c.tenant_id = l.tenant_id
   WHERE l.token = $1`, [token]) : null;

function estadoPublico(l: FilaPublica): EstadoPublico {
  if (l.estado === 'PAGADO') return 'PAGADO';
  if (Number(l.en_duda) > 0) return 'VERIFICANDO';
  const cobrable = l.estado === 'ACTIVO' && new Date(l.vence_en) > new Date() && Boolean(l.empresa_activa)
    && l.cuenta_estado !== null && !['PAGADO', 'ANULADO'].includes(l.cuenta_estado) && Number(l.saldo_pendiente) + 0.004 >= Number(l.monto);
  return cobrable ? 'DISPONIBLE' : 'NO_DISPONIBLE';
}

/** Solo lo necesario para reconocer el cobro: ni nombre ni identificación del cliente. */
export async function verLinkPublico(token: string): Promise<LinkPublico | null> {
  if (!await linksDisponibles()) return null;
  const l = await buscarPublico(token);
  return l && { empresa: l.empresa, documento: l.numero_documento, monto: Number(l.monto), estado: estadoPublico(l) };
}

/** Prepara el pago en PayPhone y devuelve la dirección donde el cliente escribe su tarjeta. */
export async function iniciarPago(token: string): Promise<string> {
  await exigirLinks();
  const l = await buscarPublico(token);
  if (!l || estadoPublico(l) !== 'DISPONIBLE') throw new CatalogoInvalido('Este link ya no está disponible.', 409);
  const cuenta = await cuentaPayphone(l.tenant_id);
  if (!cuenta) throw new CatalogoInvalido('La empresa no tiene activos los pagos en línea.', 409);
  const base = urlPublica();
  const id = randomUUID();
  const clientTransactionId = randomBytes(8).toString('hex').slice(0, 15);
  const centavos = toCentavos(Number(l.monto));
  const ahora = new Date();
  await db.query(`INSERT INTO cobro_intentos (id, tenant_id, link_id, client_transaction_id, estado, created_at, updated_at) VALUES ($1,$2,$3,$4,'PREPARADO',$5,$6)`,
    [id, l.tenant_id, l.id, clientTransactionId, ahora, ahora]);
  const pago = await prepararPagoCon(cuenta, {
    clientTransactionId, amountCents: centavos, amountWithoutTax: centavos, amountWithTax: 0, tax: 0,
    reference: `Pago ${l.numero_documento ?? ''} a ${l.empresa}`.replace(/\s+/g, ' ').slice(0, 100),
    responseUrl: `${base}/api/pagos/respuesta`, cancellationUrl: `${base}/pagar/${l.token}?resultado=cancelado`,
  });
  if (!/^https:\/\//i.test(pago.payWithCard)) throw new Error('PayPhone devolvió una dirección no válida');
  return pago.payWithCard;
}

type FilaIntento = { id: string; tenant_id: string; link_id: string; client_transaction_id: string; payphone_id: string | null; estado: string; token: string };
const COLUMNAS_INTENTO = 'i.id, i.tenant_id, i.link_id, i.client_transaction_id, i.payphone_id, i.estado, l.token';

/** Regreso desde PayPhone. Devuelve el token del link para mostrar el resultado. */
export async function recibirRespuesta(payphoneId: number, clientTransactionId: string): Promise<string | null> {
  if (!await linksDisponibles() || !/^[0-9a-f]{15}$/.test(clientTransactionId)) return null;
  const intento = await db.queryOne<FilaIntento>(
    `SELECT ${COLUMNAS_INTENTO} FROM cobro_intentos i JOIN cobro_links l ON l.id = i.link_id WHERE i.client_transaction_id = $1`, [clientTransactionId]);
  if (!intento) return null;
  if (intento.estado === 'PREPARADO' && Number.isSafeInteger(payphoneId) && payphoneId > 0) await confirmar(intento, payphoneId);
  return intento.token;
}

/** La empresa vuelve a preguntar a PayPhone por un pago que quedó en duda. */
export async function verificarLink(tenantId: string, linkId: string): Promise<{ estado: 'PAGADO' | 'RECHAZADO' | 'POR_VERIFICAR'; mensaje: string }> {
  await exigirLinks();
  if (!esUuid(linkId)) throw new CatalogoInvalido('Link no encontrado.', 404);
  const intento = await db.queryOne<FilaIntento>(
    `SELECT ${COLUMNAS_INTENTO} FROM cobro_intentos i JOIN cobro_links l ON l.id = i.link_id
     WHERE i.tenant_id = $1 AND i.link_id = $2 AND i.estado IN ${SIN_RESOLVER} LIMIT 1`, [tenantId, linkId]);
  if (!intento?.payphone_id) throw new CatalogoInvalido('Este link no tiene pagos por verificar.', 409);
  return confirmar(intento, Number(intento.payphone_id));
}

/** Descarta un pago en duda después de revisarlo en PayPhone. No registra ningún cobro. */
export async function descartarDuda(tenantId: string, linkId: string): Promise<void> {
  await exigirLinks();
  if (!esUuid(linkId)) throw new CatalogoInvalido('Link no encontrado.', 404);
  const ahora = new Date();
  const enDuda = await db.queryOne("SELECT id FROM cobro_intentos WHERE tenant_id = $1 AND link_id = $2 AND estado = 'POR_VERIFICAR' LIMIT 1", [tenantId, linkId]);
  if (!enDuda) throw new CatalogoInvalido('Primero pulsa Verificar en PayPhone. Solo se descarta un pago cuyo resultado sigue en duda.', 409);
  await db.query(`UPDATE cobro_intentos SET estado = 'RECHAZADO', detalle = 'Descartado por la empresa después de revisarlo en PayPhone.', updated_at = $1
    WHERE tenant_id = $2 AND link_id = $3 AND estado = 'POR_VERIFICAR'`, [ahora, tenantId, linkId]);
}

type Resultado = Awaited<ReturnType<typeof verificarLink>>;

async function cerrarIntento(id: string, estado: Resultado['estado'], detalle: string): Promise<Resultado> {
  await db.query("UPDATE cobro_intentos SET estado = $1, detalle = $2, updated_at = $3 WHERE id = $4 AND estado <> 'PAGADO'", [estado, detalle.slice(0, 300), new Date(), id]);
  return { estado, mensaje: detalle };
}

/** Reserva el intento. Si algo cambió desde que el cliente abrió el link, no se confirma y PayPhone devuelve el dinero. */
async function reservar(intento: FilaIntento, payphoneId: number): Promise<{ monto: number; cuentaId: string } | Resultado> {
  return db.transaction(async (tx) => {
    const [link] = await ejecutar<{ estado: string; monto: string | number; cuenta_id: string }>(tx, 'SELECT estado, monto, cuenta_id FROM cobro_links WHERE id = $1 FOR UPDATE', [intento.link_id]);
    const [actual] = await ejecutar<{ estado: string; updated_at: string | Date }>(tx, 'SELECT estado, updated_at FROM cobro_intentos WHERE id = $1 FOR UPDATE', [intento.id]);
    if (actual.estado === 'PAGADO') return { estado: 'PAGADO', mensaje: 'Este pago ya estaba registrado.' };
    if (actual.estado === 'RECHAZADO') return { estado: 'RECHAZADO', mensaje: 'Este pago no se completó.' };
    if (actual.estado === 'CONFIRMANDO' && Date.now() - new Date(actual.updated_at).getTime() < CONFIRMACION_COLGADA_MS) {
      return { estado: 'POR_VERIFICAR', mensaje: 'PayPhone está confirmando este pago. Vuelve a verificarlo en unos minutos.' };
    }
    if (actual.estado === 'PREPARADO') {
      const [otro] = await ejecutar(tx, `SELECT id FROM cobro_intentos WHERE link_id = $1 AND estado IN ${SIN_RESOLVER} LIMIT 1`, [intento.link_id]);
      const [cuenta] = await ejecutar<{ estado: string; saldo_pendiente: string | number }>(tx, 'SELECT estado, saldo_pendiente FROM cuentas_por_cobrar WHERE tenant_id = $1 AND id = $2', [intento.tenant_id, link.cuenta_id]);
      if (otro || link.estado !== 'ACTIVO' || !cuenta || ['PAGADO', 'ANULADO'].includes(cuenta.estado) || Number(cuenta.saldo_pendiente) + 0.004 < Number(link.monto)) {
        const mensaje = 'El link dejó de estar disponible antes de confirmar. PayPhone devuelve el dinero al cliente.';
        await ejecutar(tx, "UPDATE cobro_intentos SET estado = 'RECHAZADO', detalle = $1, updated_at = $2 WHERE id = $3", [mensaje, new Date(), intento.id]);
        return { estado: 'RECHAZADO', mensaje };
      }
    }
    await ejecutar(tx, "UPDATE cobro_intentos SET estado = 'CONFIRMANDO', payphone_id = $1, updated_at = $2 WHERE id = $3", [String(payphoneId), new Date(), intento.id]);
    return { monto: Number(link.monto), cuentaId: link.cuenta_id };
  });
}

async function confirmar(intento: FilaIntento, payphoneId: number): Promise<Resultado> {
  // Antes de reservar: sin la cuenta de la empresa no se puede preguntar y el intento queda como estaba.
  const cuenta = await cuentaPayphone(intento.tenant_id);
  if (!cuenta) return { estado: 'POR_VERIFICAR', mensaje: 'La cuenta de PayPhone no está conectada.' };
  const reserva = await reservar(intento, payphoneId);
  if ('estado' in reserva) return reserva;

  let pago: ConfirmPaymentResult;
  try {
    pago = await confirmarPagoCon(cuenta, { id: payphoneId, clientTxId: intento.client_transaction_id });
  } catch (error) {
    console.error('[Link de cobro] confirmar', intento.id, error instanceof Error ? error.message : error);
    return cerrarIntento(intento.id, 'POR_VERIFICAR', 'PayPhone no respondió. No sabemos si cobró: verifícalo antes de pedir otro pago.');
  }
  if (pago.statusCode === 2) return cerrarIntento(intento.id, 'RECHAZADO', 'PayPhone no aprobó el pago.');
  if (pago.statusCode !== 3) return cerrarIntento(intento.id, 'POR_VERIFICAR', 'PayPhone todavía no aprueba el pago.');
  if (pago.clientTransactionId !== intento.client_transaction_id || Number(pago.amount) !== toCentavos(reserva.monto)) {
    return cerrarIntento(intento.id, 'POR_VERIFICAR', 'PayPhone aprobó un pago con otros datos. Revísalo en tu cuenta de PayPhone.');
  }

  try {
    await db.transaction(async (tx) => {
      const [actual] = await ejecutar<{ estado: string }>(tx, 'SELECT estado FROM cobro_intentos WHERE id = $1 FOR UPDATE', [intento.id]);
      if (actual.estado === 'PAGADO') return;
      const ahora = new Date();
      await aplicarPagoCobrar(tx, intento.tenant_id, reserva.cuentaId, {
        fecha: hoyEcuador(), monto: reserva.monto, metodoPago: 'PAYPHONE', referencia: String(pago.transactionId ?? payphoneId).slice(0, 100),
        notas: `Link de cobro. Autorización ${pago.authorizationCode ?? 'sin código'}.`,
      }, { exacto: true });
      await ejecutar(tx, "UPDATE cobro_intentos SET estado = 'PAGADO', autorizacion = $1, detalle = NULL, updated_at = $2 WHERE id = $3", [pago.authorizationCode?.slice(0, 50) ?? null, ahora, intento.id]);
      await ejecutar(tx, "UPDATE cobro_links SET estado = 'PAGADO', pagado_en = $1 WHERE id = $2", [ahora, intento.link_id]);
    });
  } catch (error) {
    console.error('[Link de cobro] registrar', intento.id, error instanceof Error ? error.message : error);
    return cerrarIntento(intento.id, 'POR_VERIFICAR', 'PayPhone cobró el pago, pero la cuenta cambió y no se pudo registrar. Revisa el saldo y la transacción en PayPhone.');
  }
  return { estado: 'PAGADO', mensaje: 'Pago confirmado y registrado en la cuenta.' };
}
