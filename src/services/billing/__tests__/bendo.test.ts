import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bendoLinkConfirmsPaid, extractCheckoutUrl, extractPaymentLinkId, getBendoConfig, parseBendoWebhook,
} from "../bendo";

afterEach(() => vi.unstubAllEnvs());

describe("BENDO config", () => {
  it("sin credenciales no está configurado", () => {
    vi.stubEnv("BENDO_CLIENT_ID", "");
    vi.stubEnv("BENDO_CLIENT_SECRET", "");
    expect(getBendoConfig()).toBeNull();
  });

  it("staging por defecto con checkout documentado y webhook desde la URL de la app", () => {
    vi.stubEnv("BENDO_CLIENT_ID", "id");
    vi.stubEnv("BENDO_CLIENT_SECRET", "secret");
    vi.stubEnv("BENDO_ENV", "");
    vi.stubEnv("BENDO_WEBHOOK_URL", "");
    vi.stubEnv("PAYPHONE_APP_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://ati.example.com/");
    const cfg = getBendoConfig()!;
    expect(cfg.env).toBe("staging");
    expect(cfg.apiBase).toBe("https://api.stg.geopagos.io");
    expect(cfg.checkoutBase).toBe("https://bendo-checkout.preprod.geopagos.com/orders");
    expect(cfg.webhookUrl).toBe("https://ati.example.com/api/billing/bendo/webhook");
  });

  it("production sin BENDO_CHECKOUT_BASE_URL no inventa checkout", () => {
    vi.stubEnv("BENDO_CLIENT_ID", "id");
    vi.stubEnv("BENDO_CLIENT_SECRET", "secret");
    vi.stubEnv("BENDO_ENV", "production");
    vi.stubEnv("BENDO_CHECKOUT_BASE_URL", "");
    const cfg = getBendoConfig()!;
    expect(cfg.apiBase).toBe("https://api.geopagos.io");
    expect(cfg.checkoutBase).toBe("");
  });
});

describe("respuestas de link", () => {
  const cfg = { checkoutBase: "https://checkout.test/orders" } as Parameters<typeof extractCheckoutUrl>[2];

  it("lee el id y prioriza checkout_url de la API", () => {
    const body = { data: { id: "L1" }, transaction_data: { checkout_url: "https://diners.test/orders/L1" } };
    expect(extractPaymentLinkId(body)).toBe("L1");
    expect(extractCheckoutUrl(body, "L1", cfg)).toBe("https://diners.test/orders/L1");
    expect(extractCheckoutUrl({}, "L1", cfg)).toBe("https://checkout.test/orders/L1");
  });

  it("confirma pagado por status o por payments aprobados", () => {
    expect(bendoLinkConfirmsPaid({ status: "success" }).pagado).toBe(true);
    expect(bendoLinkConfirmsPaid({ data: { order: { status: "PAID" } } }).pagado).toBe(true);
    const porPago = bendoLinkConfirmsPaid({ payments: [{ status: "approved", id: "T9", authorization_code: "A1" }] });
    expect(porPago).toEqual({ pagado: true, transactionId: "T9", authorizationCode: "A1" });
    expect(bendoLinkConfirmsPaid({ status: "PENDING", payments: [{ status: "declined" }] }).pagado).toBe(false);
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
