import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bendoLinkConfirmsPaid, bendoLinkPayload, bendoLinkTotalCents, bendoWebhookProof, bendoWebhookProofValid, bendoWebhookUrl,
  createBendoPaymentLink, extractCheckoutUrl, extractPaymentLinkId, getBendoConfig, getBendoPaymentLink,
  parseBendoWebhook,
} from "../bendo";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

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
  it("envía el total con IVA incluido en unit_price (sin taxes) y arma el webhook con pago y prueba HMAC", () => {
    const cfg = { webhookSecret: "abc" } as NonNullable<ReturnType<typeof getBendoConfig>>;
    const webhookUrl = bendoWebhookUrl("https://ati.example.com/", "p-1", cfg);
    expect(webhookUrl).toBe(`https://ati.example.com/api/billing/bendo/webhook?pago=p-1&proof=${bendoWebhookProof("abc", "p-1")}`);
    expect(webhookUrl).not.toContain("abc&");
    expect(bendoWebhookProofValid("abc", "p-1", bendoWebhookProof("abc", "p-1"))).toBe(true);
    expect(bendoWebhookProofValid("abc", "p-2", bendoWebhookProof("abc", "p-1"))).toBe(false);
    expect(bendoWebhookProofValid("otro", "p-1", bendoWebhookProof("abc", "p-1"))).toBe(false);
    const payload = bendoLinkPayload({ subtotalCentavos: 990, ivaCentavos: 149, descripcion: "ATI", pointOfSale: "pos", webhookUrl });
    expect(payload).toMatchObject({
      items: [{ unit_price: 11.39, quantity: 1, description: "ATI" }],
      successful_payment_quantity_limit: 1,
      webhook_version: "V4",
    });
    expect(payload).not.toHaveProperty("taxes");
  });

  it("interpreta total_amount en centavos y descarta formatos inválidos", () => {
    expect(bendoLinkTotalCents({ data: { total_amount: 11.39 } })).toBe(1139);
    expect(bendoLinkTotalCents({ data: { total_amount: "11.3900" } })).toBe(1139);
    expect(bendoLinkTotalCents({ data: { total_amount: "11" } })).toBe(1100);
    expect(bendoLinkTotalCents({ data: { total_amount: "abc" } })).toBeNull();
    expect(bendoLinkTotalCents({ data: {} })).toBeNull();
  });

  it("prioriza transaction_data.checkout_url, rechaza credenciales en la URL y usa la URL base como respaldo", () => {
    const body = { data: { id: "L1", transaction_data: { checkout_url: "https://diners.test/orders/L1" } } };
    expect(extractPaymentLinkId(body)).toBe("L1");
    expect(extractCheckoutUrl(body, "L1", "https://checkout.test/orders")).toBe("https://diners.test/orders/L1");
    expect(extractCheckoutUrl({ data: { checkout_url: "https://user:pass@evil.test/orders/L1" } }, "L1", "")).toBe("");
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

  it.each(["NOT_APPROVED", "UNPAID", "UNSUCCESSFUL", "NOT_COMPLETED"])(
    "no confirma un pago con estado %s",
    (status) => {
      expect(bendoLinkConfirmsPaid({ payments: [{ id: "T1", status }] }).pagado).toBe(false);
    },
  );

  it("requiere una transacción identificable para confirmar un pago", () => {
    expect(bendoLinkConfirmsPaid({ payments: [null, {}, { status: "approved" }] }).pagado).toBe(false);
  });

  it("crea el checkout en staging y confirma el mismo enlace tras el pago", async () => {
    credenciales("staging");
    const fetchBendo = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ data: [{ uuid: "test-pos" }] }))
      .mockResolvedValueOnce(Response.json({ data: {
        id: "test-link",
        transaction_data: { checkout_url: "https://checkout.test/test-link" },
      } }))
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ data: { payments: [] } }))
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ data: { payments: [{ id: "test-tx", status: "APPROVED" }] } }));
    vi.stubGlobal("fetch", fetchBendo);

    const link = await createBendoPaymentLink({
      pagoId: "test-payment",
      appUrl: "https://ati.example.test",
      subtotalCentavos: 990,
      ivaCentavos: 149,
      descripcion: "ATI Básico · Suscripción mensual",
    });
    expect(link).toEqual({ paymentLinkId: "test-link", checkoutUrl: "https://checkout.test/test-link" });
    expect(fetchBendo.mock.calls[2][0]).toBe("https://api.stg.geopagos.io/api/v4/payments/links");
    const sentBody = JSON.parse(String(fetchBendo.mock.calls[2][1]?.body));
    expect(sentBody).toMatchObject({
      items: [{ unit_price: 11.39, quantity: 1 }],
      point_of_sale: "test-pos",
      webhook_url: bendoWebhookUrl("https://ati.example.test", "test-payment", getBendoConfig()!),
    });
    expect(sentBody).not.toHaveProperty("taxes");
    expect(bendoLinkConfirmsPaid(await getBendoPaymentLink(link.paymentLinkId)).pagado).toBe(false);
    expect(bendoLinkConfirmsPaid(await getBendoPaymentLink(link.paymentLinkId))).toMatchObject({
      pagado: true,
      transactionId: "test-tx",
    });
    expect(fetchBendo.mock.calls[6][0]).toBe("https://api.stg.geopagos.io/api/v4/payments/links/test-link");
  });

  it("rechaza un link cuya respuesta devuelve un total_amount distinto al esperado", async () => {
    credenciales("staging");
    const fetchBendo = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ access_token: "test-token" }))
      .mockResolvedValueOnce(Response.json({ data: [{ uuid: "test-pos" }] }))
      .mockResolvedValueOnce(Response.json({ data: {
        id: "test-link",
        total_amount: 9.9,
        transaction_data: { checkout_url: "https://checkout.test/test-link" },
      } }));
    vi.stubGlobal("fetch", fetchBendo);

    await expect(createBendoPaymentLink({
      pagoId: "test-payment",
      appUrl: "https://ati.example.test",
      subtotalCentavos: 990,
      ivaCentavos: 149,
      descripcion: "ATI Básico · Suscripción mensual",
    })).rejects.toThrow("importe distinto");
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
