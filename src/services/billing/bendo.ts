/**
 * Cliente BENDO (Geopagos) — cobro con tarjeta mediante payment links.
 * Mismo modelo que exacontable (lib/bendo.ts):
 * - La configuración vive en metodos_pago (codigo BENDO): columna `config` (JSON), `es_sandbox` y `activo`.
 *   Se edita en Administración → Métodos de pago. BENDO_CLIENT_ID / BENDO_CLIENT_SECRET /
 *   BENDO_CHECKOUT_BASE_URL del entorno solo son respaldo.
 * - token client_credentials → punto de venta → POST /api/v4/payments/links → checkout_url.
 * - El webhook V4 no trae firma: su URL lleva el id del pago y una prueba HMAC con BENDO_WEBHOOK_SECRET
 *   (propio de EXA ATI), y el pago siempre se confirma con GET del link.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/services/sri-api/db";

export const BENDO_CODIGO = "BENDO";
export const SECRET_MASK = "********";
const TIMEOUT_MS = 20_000;

const ENV_DEFAULTS = {
  sandbox: {
    authUrl:
      "https://idp.stg.geopagos.io/auth/realms/stg_c6c40b3b-9cb7-5adc-82a8-28cae4c2cfd4/protocol/openid-connect/token",
    apiBase: "https://api.stg.geopagos.io",
    checkoutBase: "https://bendo-checkout.preprod.geopagos.com/orders",
  },
  production: {
    authUrl:
      "https://idp.prd.geopagos.io/auth/realms/c6c40b3b-9cb7-5adc-82a8-28cae4c2cfd4/protocol/openid-connect/token",
    apiBase: "https://api.geopagos.io",
    checkoutBase: "",
  },
} as const;

/** Lo que se guarda en metodos_pago.config para BENDO. */
export interface BendoStoredConfig {
  clientId?: string;
  clientSecret?: string;
  pointOfSale?: string;
  authUrl?: string;
  apiBaseUrl?: string;
  checkoutBaseUrl?: string;
  webhookSecret?: string;
}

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

export function parseStoredConfig(raw: unknown): BendoStoredConfig {
  if (!raw) return {};
  if (typeof raw === "object") return raw as BendoStoredConfig;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function resolveBendoConfig(raw: unknown, isSandbox: boolean): BendoConfig {
  const stored = parseStoredConfig(raw);
  const defaults = isSandbox ? ENV_DEFAULTS.sandbox : ENV_DEFAULTS.production;
  return {
    isSandbox,
    clientId: clean(stored.clientId) || clean(process.env.BENDO_CLIENT_ID),
    clientSecret: clean(stored.clientSecret) || clean(process.env.BENDO_CLIENT_SECRET),
    pointOfSale: clean(stored.pointOfSale),
    authUrl: clean(stored.authUrl) || defaults.authUrl,
    apiBase: trimSlash(clean(stored.apiBaseUrl) || defaults.apiBase),
    checkoutBase: trimSlash(
      clean(stored.checkoutBaseUrl) || clean(process.env.BENDO_CHECKOUT_BASE_URL) || defaults.checkoutBase,
    ),
    webhookSecret: clean(stored.webhookSecret),
  };
}

interface BendoRow { activo: boolean; es_sandbox: boolean; config: unknown }

async function loadRow(): Promise<BendoRow | null> {
  return db.queryOne<BendoRow>(
    "SELECT activo, es_sandbox, config FROM metodos_pago WHERE codigo = $1",
    [BENDO_CODIGO],
  );
}

/** Secreto del webhook derivado del Client Secret (solo servidor) cuando no hay uno guardado. */
export function deriveWebhookSecret(clientSecret: string) {
  return createHash("sha256").update(`exa-ati:bendo-webhook:${clientSecret}`).digest("hex").slice(0, 48);
}

/** Credenciales completas del entorno: BENDO_CLIENT_ID, BENDO_CLIENT_SECRET y BENDO_ENV. */
export function bendoFromEnv(): BendoConfig | null {
  if (!clean(process.env.BENDO_CLIENT_ID) || !clean(process.env.BENDO_CLIENT_SECRET)) return null;
  const sandbox = clean(process.env.BENDO_ENV).toLowerCase() !== "production";
  const cfg = resolveBendoConfig({ pointOfSale: clean(process.env.BENDO_POINT_OF_SALE) }, sandbox);
  return { ...cfg, webhookSecret: clean(process.env.BENDO_WEBHOOK_SECRET) || deriveWebhookSecret(cfg.clientSecret) };
}

/**
 * Configuración vigente:
 * - Si Administración guardó credenciales, manda la base (activo, sandbox y config).
 * - Si no, se usan las variables de entorno y el método queda disponible con ellas
 *   (BENDO_ENABLED=false lo apaga).
 * Con `requireActive` (por defecto) devuelve null si está desactivado o incompleto.
 */
export async function getBendoConfig(options: { requireActive?: boolean } = {}): Promise<BendoConfig | null> {
  const { requireActive = true } = options;
  const row = await loadRow().catch(() => null);
  const stored = parseStoredConfig(row?.config);
  if (row && clean(stored.clientId) && clean(stored.clientSecret)) {
    if (requireActive && !row.activo) return null;
    const cfg = resolveBendoConfig(stored, row.es_sandbox !== false);
    return { ...cfg, webhookSecret: cfg.webhookSecret || deriveWebhookSecret(cfg.clientSecret) };
  }
  if (requireActive && clean(process.env.BENDO_ENABLED).toLowerCase() === "false") return null;
  return bendoFromEnv();
}

export async function isBendoConfigured(): Promise<boolean> {
  return (await getBendoConfig()) !== null;
}

async function requireConfig(cfg?: BendoConfig | null): Promise<BendoConfig> {
  const resolved = cfg ?? (await getBendoConfig());
  if (!resolved) throw new BendoError("El pago con tarjeta BENDO no está disponible.", 400);
  return resolved;
}

/** Oculta secretos antes de enviar la configuración al navegador. */
export function maskBendoConfig(raw: unknown) {
  const { webhookSecret: _omit, ...rest } = parseStoredConfig(raw);
  void _omit;
  return { ...rest, clientSecret: rest.clientSecret ? SECRET_MASK : "" };
}

/**
 * Combina lo que llega del panel con lo guardado: conserva clientSecret si llega vacío o
 * enmascarado y nunca permite que el cliente fije webhookSecret.
 */
export function mergeBendoConfig(existingRaw: unknown, incoming: BendoStoredConfig): BendoStoredConfig {
  const existing = parseStoredConfig(existingRaw);
  const secret = clean(incoming.clientSecret);
  return {
    clientId: clean(incoming.clientId),
    clientSecret: !secret || secret === SECRET_MASK ? existing.clientSecret : secret,
    pointOfSale: clean(incoming.pointOfSale),
    checkoutBaseUrl: trimSlash(clean(incoming.checkoutBaseUrl)),
    authUrl: clean(incoming.authUrl) || undefined,
    apiBaseUrl: clean(incoming.apiBaseUrl) || undefined,
    webhookSecret: existing.webhookSecret || randomBytes(24).toString("hex"),
  };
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

/** BENDO entrega la URL real en transaction_data.checkout_url; la URL base es solo respaldo. */
export function extractCheckoutUrl(body: Json, linkId: string, checkoutBase: string): string {
  const r = root(body);
  const candidates = [
    str((r.transaction_data as Json | undefined)?.checkout_url),
    str((body.transaction_data as Json | undefined)?.checkout_url),
    str(r.url), str(r.checkout_url), str(r.payment_url), str(body.checkout_url),
  ];
  for (const value of candidates) {
    if (value.startsWith("https://")) return value;
  }
  if (!linkId || !checkoutBase) return "";
  const id = encodeURIComponent(linkId);
  const template = /\/(?:\{PAYMENT_LINK_ID\}|%7BPAYMENT_LINK_ID%7D)$/i;
  return template.test(checkoutBase) ? checkoutBase.replace(template, `/${id}`) : `${checkoutBase}/${id}`;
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

/** Cuerpo del link: IVA desglosado en `taxes` para que BENDO cobre exactamente el total. */
export function bendoLinkPayload(input: {
  subtotalCentavos: number; ivaCentavos: number; descripcion: string; pointOfSale: string; webhookUrl: string;
}) {
  const body: Json = {
    source: "ecommerce",
    items: [{ unit_price: input.subtotalCentavos / 100, quantity: 1, description: input.descripcion }],
    expires_in_minutes: 1440,
    successful_payment_quantity_limit: 1,
    point_of_sale: input.pointOfSale,
    webhook_url: input.webhookUrl,
    webhook_version: "V4",
  };
  if (input.ivaCentavos > 0) body.taxes = [{ amount: input.ivaCentavos / 100, description: "IVA" }];
  return body;
}

/** Crea un payment link de un solo pago con vigencia de 24 horas. */
export async function createBendoPaymentLink(input: {
  pagoId: string; appUrl: string; subtotalCentavos: number; ivaCentavos: number; descripcion: string;
}, config?: BendoConfig | null): Promise<{ paymentLinkId: string; checkoutUrl: string }> {
  const cfg = await requireConfig(config);
  if (!input.appUrl.startsWith("https://")) {
    throw new BendoError("La URL pública de la app debe usar HTTPS para recibir el webhook de BENDO.", 400);
  }
  const token = await getBendoAccessToken(cfg);
  const pointOfSale = await getBendoPointOfSale(cfg, token);
  const { status, body } = await http(`${cfg.apiBase}/api/v4/payments/links`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(bendoLinkPayload({
      ...input, pointOfSale, webhookUrl: bendoWebhookUrl(input.appUrl, input.pagoId, cfg),
    })),
  });
  if (status < 200 || status >= 300 || !body || Array.isArray(body)) {
    throw new BendoError(`BENDO no pudo crear el link de pago: ${apiErrorMessage(body, status, "Crear link")}`);
  }
  const paymentLinkId = extractPaymentLinkId(body);
  if (!paymentLinkId) throw new BendoError("BENDO no devolvió el identificador del link de pago.");
  const checkoutUrl = extractCheckoutUrl(body, paymentLinkId, cfg.checkoutBase);
  if (!checkoutUrl) throw new BendoError("Falta configurar la URL de checkout de BENDO para producción.", 503);
  return { paymentLinkId, checkoutUrl };
}

/** GET /api/v4/payments/links/{id} */
export async function getBendoPaymentLink(linkId: string, config?: BendoConfig | null): Promise<Json> {
  const cfg = await requireConfig(config);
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
  if (payments.length === 0) return vacio;
  const estado = (p: Json) => str(p?.status) || str(p?.state);
  const conEstado = payments.filter((p) => estado(p));
  const aprobado = conEstado.length === 0
    ? payments[0]
    : conEstado.find((p) => /approved|success|paid|completed/i.test(estado(p)));
  if (!aprobado) return vacio;
  return {
    pagado: true,
    transactionId: str(aprobado.id) || str(aprobado.transaction_id),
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
