import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bendoLinkConfirmsPaid, bendoLinkPayload, bendoWebhookProof, bendoWebhookProofValid, bendoWebhookUrl,
  extractCheckoutUrl, extractPaymentLinkId, getBendoConfig, parseBendoWebhook,
} from "../bendo";

afterEach(() => vi.unstubAllEnvs());

function credenciales(env: string) {
  vi.stubEnv("BENDO_CLIENT_ID", "id");
  vi.stubEnv("BENDO_CLIENT_SECRET", "secret");
  vi.stubEnv("BENDO_WEBHOOK_SECRET", "w".repeat(48));
  vi.stubEnv("BENDO_ENV", env);
  vi.stubEnv("BENDO_POINT_OF_SALE", "");
  vi.stubEnv("BENDO_CHECKOUT_BASE_URL", "");
}

describe("configuración BENDO por variables de entorno", () => {
  it("sin credenciales o sin secreto de webhook suficiente no está disponible", () => {
    credenciales("production");
    vi.stubEnv("BENDO_CLIENT_SECRET", "");
    expect(getBendoConfig()).toBeNull();
    credenciales("production");
    vi.stubEnv("BENDO_WEBHOOK_SECRET", "corto");
    expect(getBendoConfig()).toBeNull();
  });

  it("staging usa los endpoints de pruebas y el checkout de preproducción", () => {
    credenciales("staging");
    expect(getBendoConfig()).toMatchObject({
      isSandbox: true,
      apiBase: "https://api.stg.geopagos.io",
      checkoutBase: "https://bendo-checkout.preprod.geopagos.com/orders",
    });
  });

  it("production usa la API de producción y el checkout configurado", () => {
    credenciales("production");
    expect(getBendoConfig()?.checkoutBase).toBe("");
    vi.stubEnv("BENDO_CHECKOUT_BASE_URL", "https://checkout.bendo.ec/orders/");
    expect(getBendoConfig()).toMatchObject({
      isSandbox: false,
      apiBase: "https://api.geopagos.io",
      checkoutBase: "https://checkout.bendo.ec/orders",
    });
  });
});

describe("link de pago", () => {
  it("desglosa el IVA en taxes y arma el webhook con pago y secreto", () => {
    const cfg = { webhookSecret: "abc" } as NonNullable<ReturnType<typeof getBendoConfig>>;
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
