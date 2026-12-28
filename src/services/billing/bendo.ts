/**
 * Cliente BENDO (Geopagos) — cobro con tarjeta mediante payment links.
 * Igual que Business Bot Center: la configuración vive solo en variables de entorno del servidor.
 *   BENDO_ENV=production|staging, BENDO_CLIENT_ID, BENDO_CLIENT_SECRET, BENDO_WEBHOOK_SECRET (propio de EXA ATI),
 *   BENDO_CHECKOUT_BASE_URL (respaldo; obligatoria en production), BENDO_POINT_OF_SALE (opcional).
 * - token client_credentials → punto de venta → POST /api/v4/payments/links → checkout_url.
 * - El webhook V4 no trae firma: su URL lleva el id del pago y una prueba HMAC con BENDO_WEBHOOK_SECRET,
 *   y el pago siempre se confirma con GET del link.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const TIMEOUT_MS = 20_000;
const REALM = "c6c40b3b-9cb7-5adc-82a8-28cae4c2cfd4";

export interface BendoConfig {
  isSandbox: boolean;
  clientId: string;
  clientSecret: string;
  pointOfSale: string;
  authUrl: string;
  apiBase: string;
  checkoutBase: string;
  webhookSecret: string;
}

type Json = Record<string, unknown>;

export class BendoError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

function clean(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}

function trimSlash(v: string) {
  return v.replace(/\/+$/, "");
}

/** Configuración desde el entorno. Sin credenciales o sin un secreto de webhook de 24+ caracteres: null. */
export function getBendoConfig(): BendoConfig | null {
  const clientId = clean(process.env.BENDO_CLIENT_ID);
  const clientSecret = clean(process.env.BENDO_CLIENT_SECRET);
  const webhookSecret = clean(process.env.BENDO_WEBHOOK_SECRET);
  if (!clientId || !clientSecret || webhookSecret.length < 24) return null;
  return bendoConfigComercio({ clientId, clientSecret, webhookSecret, pointOfSale: clean(process.env.BENDO_POINT_OF_SALE) });
}

/** Credenciales de un comercio en el ambiente de esta instalación (BENDO_ENV). */
export function bendoConfigComercio(comercio: Pick<BendoConfig, "clientId" | "clientSecret" | "webhookSecret" | "pointOfSale">): BendoConfig {
  const production = clean(process.env.BENDO_ENV).toLowerCase() === "production";
  return {
    isSandbox: !production,
    ...comercio,
    authUrl: production
      ? `https://idp.prd.geopagos.io/auth/realms/${REALM}/protocol/openid-connect/token`
      : `https://idp.stg.geopagos.io/auth/realms/stg_${REALM}/protocol/openid-connect/token`,
    apiBase: production ? "https://api.geopagos.io" : "https://api.stg.geopagos.io",
    checkoutBase: trimSlash(clean(process.env.BENDO_CHECKOUT_BASE_URL)
      || (production ? "" : "https://bendo-checkout.preprod.geopagos.com/orders")),
  };
}

export function isBendoConfigured(): boolean {
  return getBendoConfig() !== null;
}

function requireConfig(cfg?: BendoConfig | null): BendoConfig {
  const resolved = cfg ?? getBendoConfig();
  if (!resolved) throw new BendoError("El pago con tarjeta BENDO no está disponible.", 400);
  return resolved;
}

async function http(url: string, init: RequestInit): Promise<{ status: number; body: Json | Json[] | null }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  } catch (error) {
    throw new BendoError(`No se pudo conectar con BENDO: ${error instanceof Error ? error.message : "error de red"}`);
  }
  const text = await res.text();
  let body: Json | Json[] | null = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function apiErrorMessage(body: unknown, status: number, fallback: string) {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const b = body as Json;
    for (const key of ["error_description", "message", "errors", "title", "error"]) {
      const v = b[key];
      if (typeof v === "string" && v) return v;
      if (v && typeof v === "object") return JSON.stringify(v);
    }
  }
  return `${fallback} HTTP ${status}`;
}

/** Token client_credentials (scope=openid). Nunca registrar el secreto ni el token. */
export async function getBendoAccessToken(cfg: BendoConfig): Promise<string> {
  const { status, body } = await http(cfg.authUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      scope: "openid",
      grant_type: "client_credentials",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
    }).toString(),
  });
  const token = body && !Array.isArray(body) ? body.access_token : null;
  if (status < 200 || status >= 300 || typeof token !== "string" || !token) {
    throw new BendoError(`No se pudo autenticar con BENDO: ${apiErrorMessage(body, status, "Auth")}`);
  }
  return token;
}

/** Punto de venta configurado o, si no hay, el primero del comercio (GET /api/v4/points-of-sale). */
export async function getBendoPointOfSale(cfg: BendoConfig, token: string): Promise<string> {
  if (cfg.pointOfSale) return cfg.pointOfSale;
  const { status, body } = await http(`${cfg.apiBase}/api/v4/points-of-sale`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (status < 200 || status >= 300) {
    throw new BendoError(`No se obtuvo punto de venta BENDO: ${apiErrorMessage(body, status, "POS")}`);
  }
  const list = Array.isArray(body) ? body : Array.isArray(body?.data) ? (body.data as Json[]) : [];
  const first = list[0];
  const uuid = first && (typeof first.uuid === "string" ? first.uuid : typeof first.id === "string" ? first.id : "");
  if (!uuid) throw new BendoError("BENDO no devolvió puntos de venta para estas credenciales.");
  return uuid;
}

function str(v: unknown) {
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

function root(body: Json): Json {
  return body.data && typeof body.data === "object" && !Array.isArray(body.data) ? (body.data as Json) : body;
}

export function extractPaymentLinkId(body: Json): string {
  const r = root(body);
  return str(r.payment_link_id) || str(r.id) || str(r.uuid) || str(body.payment_link_id) || str(body.id);
}

function safeHttpsUrl(value: string): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

/** BENDO entrega la URL real en transaction_data.checkout_url; la URL base es solo respaldo. */
export function extractCheckoutUrl(body: Json, linkId: string, checkoutBase: string): string {
  const r = root(body);
  const candidates = [
    str((r.transaction_data as Json | undefined)?.checkout_url),
    str((body.transaction_data as Json | undefined)?.checkout_url),
    str(r.url), str(r.checkout_url), str(r.payment_url), str(body.checkout_url),
  ];
  for (const value of candidates) {
    const safe = safeHttpsUrl(value);
    if (safe) return safe;
  }
  if (!linkId || !checkoutBase) return "";
  const id = encodeURIComponent(linkId);
  const template = /\/(?:\{PAYMENT_LINK_ID\}|%7BPAYMENT_LINK_ID%7D)$/i;
  return safeHttpsUrl(template.test(checkoutBase) ? checkoutBase.replace(template, `/${id}`) : `${checkoutBase}/${id}`);
}

/** Prueba por pago (HMAC), como Business Bot Center: el secreto nunca viaja en la URL. */
export function bendoWebhookProof(secret: string, pagoId: string) {
  return createHmac("sha256", secret).update(pagoId).digest("hex");
}

export function bendoWebhookProofValid(secret: string, pagoId: string, proof: string) {
  if (!secret || !pagoId || !proof) return false;
  const expected = Buffer.from(bendoWebhookProof(secret, pagoId));
  const received = Buffer.from(proof);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function bendoWebhookUrl(appUrl: string, pagoId: string, cfg: BendoConfig) {
  const query = new URLSearchParams({ pago: pagoId, proof: bendoWebhookProof(cfg.webhookSecret, pagoId) });
  return `${trimSlash(appUrl)}/api/billing/bendo/webhook?${query}`;
}

/** Total del link en centavos (null si la respuesta no trae `total_amount` válido). */
export function bendoLinkTotalCents(body: Json): number | null {
  const total = root(body).total_amount;
  const decimal = typeof total === "number" || typeof total === "string" ? String(total).trim() : "";
  const match = /^(\d+)(?:\.(\d{1,2})0*)?$/.exec(decimal);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * Cuerpo del link: envía el total con IVA incluido en `unit_price` (sin `taxes`),
 * porque BENDO/Geopagos devolvió solo `unit_price` como total aunque recibiera `taxes` aparte.
 */
export function bendoLinkPayload(input: {
  subtotalCentavos: number; ivaCentavos: number; descripcion: string; pointOfSale: string; webhookUrl: string; minutos?: number;
}) {
  const totalCentavos = input.subtotalCentavos + Math.max(0, input.ivaCentavos);
  return {
    source: "ecommerce",
    items: [{ unit_price: totalCentavos / 100, quantity: 1, description: input.descripcion }],
    expires_in_minutes: input.minutos ?? 1440,
    successful_payment_quantity_limit: 1,
    point_of_sale: input.pointOfSale,
    webhook_url: input.webhookUrl,
    webhook_version: "V4",
  } satisfies Json;
}

/** Crea un payment link de un solo pago. Vale 24 horas salvo que se indiquen `minutos`. */
export async function createBendoPaymentLink(input: {
  pagoId: string; appUrl: string; subtotalCentavos: number; ivaCentavos: number; descripcion: string;
  /** Por defecto, el webhook de suscripciones. */
  webhookUrl?: string; minutos?: number;
}, config?: BendoConfig | null): Promise<{ paymentLinkId: string; checkoutUrl: string }> {
  const cfg = requireConfig(config);
  if (!safeHttpsUrl(input.appUrl)) {
    throw new BendoError("La URL pública de la app debe usar HTTPS para recibir el webhook de BENDO.", 400);
  }
  const expectedTotalCents = input.subtotalCentavos + Math.max(0, input.ivaCentavos);
  const token = await getBendoAccessToken(cfg);
  const pointOfSale = await getBendoPointOfSale(cfg, token);
  const { status, body } = await http(`${cfg.apiBase}/api/v4/payments/links`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(bendoLinkPayload({
      ...input, pointOfSale, webhookUrl: input.webhookUrl ?? bendoWebhookUrl(input.appUrl, input.pagoId, cfg),
    })),
  });
  if (status < 200 || status >= 300 || !body || Array.isArray(body)) {
    throw new BendoError(`BENDO no pudo crear el link de pago: ${apiErrorMessage(body, status, "Crear link")}`);
  }
  const totalCents = bendoLinkTotalCents(body);
  if (totalCents !== null && totalCents !== expectedTotalCents) {
    throw new BendoError("BENDO devolvió un importe distinto al total solicitado.");
  }
  const paymentLinkId = extractPaymentLinkId(body);
  if (!paymentLinkId) throw new BendoError("BENDO no devolvió el identificador del link de pago.");
  const checkoutUrl = extractCheckoutUrl(body, paymentLinkId, cfg.checkoutBase);
  if (!checkoutUrl) throw new BendoError("Falta configurar la URL de checkout de BENDO para producción.", 503);
  return { paymentLinkId, checkoutUrl };
}

/** GET /api/v4/payments/links/{id} */
export async function getBendoPaymentLink(linkId: string, config?: BendoConfig | null): Promise<Json> {
  const cfg = requireConfig(config);
  const token = await getBendoAccessToken(cfg);
  const { status, body } = await http(`${cfg.apiBase}/api/v4/payments/links/${encodeURIComponent(linkId)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (status < 200 || status >= 300 || !body || Array.isArray(body)) {
    throw new BendoError(`No se pudo consultar el link BENDO: ${apiErrorMessage(body, status, "Consultar link")}`);
  }
  return body;
}

/**
 * ¿El link ya tiene un pago aprobado? Igual que exacontable: `payments[]` se llena cuando el
 * cliente paga; si los pagos traen `status`, se exige uno aprobado.
 */
export function bendoLinkConfirmsPaid(body: Json): { pagado: boolean; transactionId: string; authorizationCode: string } {
  const r = root(body);
  const payments = Array.isArray(r.payments) ? (r.payments as Json[]) : [];
  const vacio = { pagado: false, transactionId: "", authorizationCode: "" };
  const estado = (p: Json) => (str(p?.status) || str(p?.state)).trim();
  const transaccion = (p: Json) => (str(p?.id) || str(p?.transaction_id)).trim();
  const conEstado = payments.filter((p) => estado(p));
  const aprobado = conEstado.length === 0
    ? payments.find((p) => transaccion(p))
    : conEstado.find((p) => /^(approved|success|paid|completed)$/i.test(estado(p)) && transaccion(p));
  if (!aprobado) return vacio;
  return {
    pagado: true,
    transactionId: transaccion(aprobado),
    authorizationCode: str(aprobado.authorization_code),
  };
}

/** Datos relevantes del webhook V4. */
export function parseBendoWebhook(payload: Json) {
  const data = (payload.data ?? {}) as Json;
  const order = (data.order ?? {}) as Json;
  const tx = (data.transaction ?? {}) as Json;
  return {
    evento: str(payload.event),
    transactionId: str(tx.id),
    txStatus: str(tx.status),
    authorizationCode: str(tx.authorization_code),
    declineReason: str(tx.decline_reason),
    orderStatus: str(order.status),
    paymentLinkId: str(order.id) || str(order.payment_link_id) || str(data.payment_link_id),
  };
}
