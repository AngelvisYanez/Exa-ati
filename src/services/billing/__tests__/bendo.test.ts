import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/sri-api/db", () => ({ db: { queryOne: vi.fn(), query: vi.fn() } }));

import { db } from "@/services/sri-api/db";
import {
  SECRET_MASK, bendoLinkConfirmsPaid, bendoLinkPayload, bendoWebhookUrl, extractCheckoutUrl, extractPaymentLinkId,
  bendoWebhookProof, bendoWebhookProofValid, deriveWebhookSecret, getBendoConfig, maskBendoConfig, mergeBendoConfig, parseBendoWebhook, resolveBendoConfig,
} from "../bendo";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(db.queryOne).mockReset();
});

describe("configuración BENDO desde metodos_pago", () => {
  it("sandbox usa los endpoints de staging y el checkout de preproducción", () => {
    const cfg = resolveBendoConfig({ clientId: "id", clientSecret: "s" }, true);
    expect(cfg.apiBase).toBe("https://api.stg.geopagos.io");
    expect(cfg.checkoutBase).toBe("https://bendo-checkout.preprod.geopagos.com/orders");
  });

  it("producción no inventa checkout y acepta JSON en texto", () => {
    vi.stubEnv("BENDO_CHECKOUT_BASE_URL", "");
    const cfg = resolveBendoConfig(JSON.stringify({ clientId: "id" }), false);
    expect(cfg.apiBase).toBe("https://api.geopagos.io");
    expect(cfg.checkoutBase).toBe("");
    expect(cfg.clientId).toBe("id");
  });

  it("las variables de entorno solo son respaldo de las credenciales", () => {
    vi.stubEnv("BENDO_CLIENT_ID", "env-id");
    vi.stubEnv("BENDO_CLIENT_SECRET", "env-secret");
    expect(resolveBendoConfig({ clientId: "db-id" }, true)).toMatchObject({ clientId: "db-id", clientSecret: "env-secret" });
  });

  it("no está disponible si está inactivo o sin credenciales", async () => {
    vi.stubEnv("BENDO_CLIENT_ID", "");
    vi.stubEnv("BENDO_CLIENT_SECRET", "");
    const config = { clientId: "id", clientSecret: "s", webhookSecret: "w" };
    vi.mocked(db.queryOne).mockResolvedValueOnce({ activo: false, es_sandbox: true, config });
    expect(await getBendoConfig()).toBeNull();
    vi.mocked(db.queryOne).mockResolvedValueOnce({ activo: false, es_sandbox: true, config });
    expect(await getBendoConfig({ requireActive: false })).not.toBeNull();
    vi.mocked(db.queryOne).mockResolvedValueOnce({ activo: true, es_sandbox: true, config: { clientId: "id" } });
    expect(await getBendoConfig()).toBeNull();
  });

  it("solo con variables de entorno queda disponible, con secreto de webhook derivado", async () => {
    vi.stubEnv("BENDO_CLIENT_ID", "env-id");
    vi.stubEnv("BENDO_CLIENT_SECRET", "env-secret");
    vi.stubEnv("BENDO_ENV", "production");
    vi.stubEnv("BENDO_CHECKOUT_BASE_URL", "https://checkout.prod/orders");
    vi.stubEnv("BENDO_WEBHOOK_SECRET", "");
    vi.stubEnv("BENDO_ENABLED", "");
    vi.mocked(db.queryOne).mockResolvedValueOnce({ activo: false, es_sandbox: true, config: null });
    const cfg = await getBendoConfig();
    expect(cfg).toMatchObject({ clientId: "env-id", isSandbox: false, apiBase: "https://api.geopagos.io",
      checkoutBase: "https://checkout.prod/orders", webhookSecret: deriveWebhookSecret("env-secret") });
    vi.stubEnv("BENDO_ENABLED", "false");
    vi.mocked(db.queryOne).mockResolvedValueOnce(null);
    expect(await getBendoConfig()).toBeNull();
  });

  it("enmascara secretos y conserva el guardado si llega la máscara", () => {
    const guardado = { clientId: "id", clientSecret: "real", webhookSecret: "w1" };
    expect(maskBendoConfig(guardado)).toEqual({ clientId: "id", clientSecret: SECRET_MASK });
    const merged = mergeBendoConfig(guardado, { clientId: "id2", clientSecret: SECRET_MASK, webhookSecret: "hack" });
    expect(merged).toMatchObject({ clientId: "id2", clientSecret: "real", webhookSecret: "w1" });
    expect(mergeBendoConfig(null, { clientId: "x", clientSecret: "y" }).webhookSecret).toMatch(/^[0-9a-f]{48}$/);
  });
});

describe("link de pago", () => {
  it("desglosa el IVA en taxes y arma el webhook con pago y secreto", () => {
    const cfg = resolveBendoConfig({ clientId: "id", clientSecret: "s", webhookSecret: "abc" }, true);
    const webhookUrl = bendoWebhookUrl("https://ati.example.com/", "p-1", cfg);
    expect(webhookUrl).toBe(`https://ati.example.com/api/billing/bendo/webhook?pago=p-1&proof=${bendoWebhookProof("abc", "p-1")}`);
    expect(webhookUrl).not.toContain("abc&");
    expect(bendoWebhookProofValid("abc", "p-1", bendoWebhookProof("abc", "p-1"))).toBe(true);
    expect(bendoWebhookProofValid("abc", "p-2", bendoWebhookProof("abc", "p-1"))).toBe(false);
    expect(bendoWebhookProofValid("otro", "p-1", bendoWebhookProof("abc", "p-1"))).toBe(false);
    expect(bendoLinkPayload({ subtotalCentavos: 990, ivaCentavos: 149, descripcion: "ATI", pointOfSale: "pos", webhookUrl }))
      .toMatchObject({
        items: [{ unit_price: 9.9, quantity: 1, description: "ATI" }],
        taxes: [{ amount: 1.49, description: "IVA" }],
        successful_payment_quantity_limit: 1,
        webhook_version: "V4",
      });
  });

  it("prioriza transaction_data.checkout_url y usa la URL base como respaldo", () => {
    const body = { data: { id: "L1", transaction_data: { checkout_url: "https://diners.test/orders/L1" } } };
    expect(extractPaymentLinkId(body)).toBe("L1");
    expect(extractCheckoutUrl(body, "L1", "https://checkout.test/orders")).toBe("https://diners.test/orders/L1");
    expect(extractCheckoutUrl({}, "L1", "https://checkout.test/orders")).toBe("https://checkout.test/orders/L1");
    expect(extractCheckoutUrl({}, "L1", "https://checkout.test/{PAYMENT_LINK_ID}")).toBe("https://checkout.test/L1");
    expect(extractCheckoutUrl({}, "L1", "")).toBe("");
  });

  it("confirma pagado solo con payments aprobados", () => {
    expect(bendoLinkConfirmsPaid({ status: "SUCCESS" }).pagado).toBe(false);
    const porPago = bendoLinkConfirmsPaid({ data: { payments: [{ status: "approved", id: "T9", authorization_code: "A1" }] } });
    expect(porPago).toEqual({ pagado: true, transactionId: "T9", authorizationCode: "A1" });
    expect(bendoLinkConfirmsPaid({ payments: [{ status: "declined" }] }).pagado).toBe(false);
    expect(bendoLinkConfirmsPaid({ payments: [{ id: "T1" }] }).pagado).toBe(true);
  });
});

describe("webhook V4", () => {
  it("extrae evento, transacción y link", () => {
    expect(parseBendoWebhook({
      event: "TransactionCompleted",
      data: {
        order: { id: "L1", status: "SUCCESS" },
        transaction: { id: 123, status: "approved", authorization_code: "A1" },
      },
    })).toEqual({
      evento: "TransactionCompleted", transactionId: "123", txStatus: "approved",
      authorizationCode: "A1", declineReason: "", orderStatus: "SUCCESS", paymentLinkId: "L1",
    });
  });
});
