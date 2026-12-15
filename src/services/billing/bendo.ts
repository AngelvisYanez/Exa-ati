/**
 * Cliente BENDO (Geopagos) — cobro con tarjeta mediante payment links.
 * Port del flujo de exacontable (Librerias/Bendo/BendoClient.php):
 * token client_credentials → primer punto de venta → POST /api/v4/payments/links → checkout_url.
 * El pago se confirma por webhook V4 y siempre se verifica con GET del link (el webhook no trae firma).
 *
 * Variables:
 *   BENDO_ENV=staging|production
 *   BENDO_CLIENT_ID / BENDO_CLIENT_SECRET
 *   BENDO_CHECKOUT_BASE_URL   (respaldo si la API no devuelve checkout_url; obligatoria en production)
 *   BENDO_WEBHOOK_URL         (URL pública HTTPS; por defecto {APP_URL}/api/billing/bendo/webhook)
 *   BENDO_POINT_OF_SALE       (opcional; por defecto el primer punto de venta del comercio)
 */

const TIMEOUT_MS = 45_000;

export interface BendoConfig {
  env: "staging" | "production";
  clientId: string;
  clientSecret: string;
  authUrl: string;
  apiBase: string;
  checkoutBase: string;
  webhookUrl: string;
  pointOfSale: string;
}

type Json = Record<string, unknown>;

function appUrl() {
  return (process.env.PAYPHONE_APP_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "")
    .trim()
    .replace(/\/$/, "");
}

export function getBendoConfig(): BendoConfig | null {
  const clientId = process.env.BENDO_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.BENDO_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  const env = process.env.BENDO_ENV?.trim().toLowerCase() === "production" ? "production" : "staging";
  const prod = env === "production";
  const checkoutEnv = process.env.BENDO_CHECKOUT_BASE_URL?.trim().replace(/\/$/, "") ?? "";
  const base = appUrl();
  return {
    env,
    clientId,
    clientSecret,
    authUrl: prod
      ? "https://idp.prd.geopagos.io/auth/realms/c6c40b3b-9cb7-5adc-82a8-28cae4c2cfd4/protocol/openid-connect/token"
      : "https://idp.stg.geopagos.io/auth/realms/stg_c6c40b3b-9cb7-5adc-82a8-28cae4c2cfd4/protocol/openid-connect/token",
    apiBase: prod ? "https://api.geopagos.io" : "https://api.stg.geopagos.io",
    checkoutBase: checkoutEnv || (prod ? "" : "https://bendo-checkout.preprod.geopagos.com/orders"),
    webhookUrl: process.env.BENDO_WEBHOOK_URL?.trim() || (base ? `${base}/api/billing/bendo/webhook` : ""),
    pointOfSale: process.env.BENDO_POINT_OF_SALE?.trim() ?? "",
  };
}

export function isBendoConfigured(): boolean {
  return getBendoConfig() !== null;
}

function requireConfig(): BendoConfig {
  const cfg = getBendoConfig();
  if (!cfg) throw new Error("El pago con tarjeta BENDO no está disponible.");
  return cfg;
}

async function http(url: string, init: RequestInit): Promise<{ status: number; body: Json | Json[] | null }> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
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
export async function getBendoAccessToken(cfg = requireConfig()): Promise<string> {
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
    throw new Error(`No se pudo autenticar con BENDO: ${apiErrorMessage(body, status, "Auth")}`);
  }
  return token;
}

/** GET /api/v4/points-of-sale → uuid del primer punto de venta (o BENDO_POINT_OF_SALE). */
export async function getBendoPointOfSale(token: string, cfg = requireConfig()): Promise<string> {
  if (cfg.pointOfSale) return cfg.pointOfSale;
  const { status, body } = await http(`${cfg.apiBase}/api/v4/points-of-sale`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (status < 200 || status >= 300) {
    throw new Error(`No se obtuvo punto de venta BENDO: ${apiErrorMessage(body, status, "POS")}`);
  }
  const list = Array.isArray(body) ? body : Array.isArray(body?.data) ? (body.data as Json[]) : [];
  const first = list[0];
  const uuid = first && (typeof first.uuid === "string" ? first.uuid : typeof first.id === "string" ? first.id : "");
  if (!uuid) throw new Error("BENDO no tiene puntos de venta disponibles.");
  return uuid;
}

function str(v: unknown) {
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

export function extractPaymentLinkId(body: Json): string {
  const data = (body.data && typeof body.data === "object" ? body.data : {}) as Json;
  return str(body.payment_link_id) || str(body.id) || str(data.payment_link_id) || str(data.id);
}

export function extractCheckoutUrl(body: Json, linkId: string, cfg: BendoConfig): string {
  const data = (body.data && typeof body.data === "object" ? body.data : {}) as Json;
  const tx = (body.transaction_data ?? {}) as Json;
  const dataTx = (data.transaction_data ?? {}) as Json;
  const url = str(tx.checkout_url) || str(body.checkout_url) || str(dataTx.checkout_url);
  if (url) return url;
  if (linkId && cfg.checkoutBase) return `${cfg.checkoutBase}/${encodeURIComponent(linkId)}`;
  return "";
}

/** Crea un payment link de un solo pago. `totalCentavos` ya incluye IVA. */
export async function createBendoPaymentLink(input: {
  totalCentavos: number;
  descripcion: string;
}): Promise<{ paymentLinkId: string; checkoutUrl: string }> {
  const cfg = requireConfig();
  if (!cfg.webhookUrl.startsWith("https://")) {
    throw new Error("Configura BENDO_WEBHOOK_URL (o la URL pública de la app) con HTTPS.");
  }
  const token = await getBendoAccessToken(cfg);
  const pointOfSale = await getBendoPointOfSale(token, cfg);
  const { status, body } = await http(`${cfg.apiBase}/api/v4/payments/links`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      source: "ecommerce",
      items: [{ unit_price: Number((input.totalCentavos / 100).toFixed(2)), quantity: 1, description: input.descripcion }],
      expires_in_minutes: 1440,
      successful_payment_quantity_limit: 1,
      point_of_sale: pointOfSale,
      webhook_url: cfg.webhookUrl,
      webhook_version: "V4",
    }),
  });
  // 201 esperado; staging responde 200.
  if ((status !== 200 && status !== 201) || !body || Array.isArray(body)) {
    throw new Error(`BENDO no pudo crear el link de pago: ${apiErrorMessage(body, status, "Crear link")}`);
  }
  const paymentLinkId = extractPaymentLinkId(body);
  if (!paymentLinkId) throw new Error("BENDO no devolvió el identificador del link de pago.");
  const checkoutUrl = extractCheckoutUrl(body, paymentLinkId, cfg);
  if (!checkoutUrl.startsWith("https://")) throw new Error("BENDO no devolvió una URL de pago segura.");
  return { paymentLinkId, checkoutUrl };
}

/** GET /api/v4/payments/links/{id} */
export async function getBendoPaymentLink(linkId: string, token?: string): Promise<Json> {
  const cfg = requireConfig();
  const bearer = token ?? (await getBendoAccessToken(cfg));
  const { status, body } = await http(`${cfg.apiBase}/api/v4/payments/links/${encodeURIComponent(linkId)}`, {
    headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
  });
  if (status < 200 || status >= 300 || !body || Array.isArray(body)) {
    throw new Error(`No se pudo consultar el link BENDO: ${apiErrorMessage(body, status, "Consultar link")}`);
  }
  return body;
}

const PAGADO = new Set(["SUCCESS", "APPROVED", "PAID", "COMPLETED"]);

/** ¿El GET del link confirma un pago aprobado? Mismo criterio que exacontable. */
export function bendoLinkConfirmsPaid(body: Json): { pagado: boolean; transactionId: string; authorizationCode: string } {
  const nodes = [body, body.data].filter((n): n is Json => Boolean(n) && typeof n === "object" && !Array.isArray(n));
  for (const node of nodes) {
    const order = (node.order ?? {}) as Json;
    const status = (str(node.status) || str(order.status)).toUpperCase();
    const payments = Array.isArray(node.payments) ? (node.payments as Json[]) : [];
    const aprobado = payments.find((p) => ["approved", "success"].includes(str(p?.status).toLowerCase()));
    if (PAGADO.has(status) || aprobado) {
      return {
        pagado: true,
        transactionId: str(aprobado?.id) || str(aprobado?.transaction_id),
        authorizationCode: str(aprobado?.authorization_code),
      };
    }
  }
  return { pagado: false, transactionId: "", authorizationCode: "" };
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
