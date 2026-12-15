import { PLANES_ATI, PLAN_UNICO, precioUsd } from "./plan-unico";

/** Constantes SEO / GEO Ecuador para marketing EXA ATI. */

export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.PAYPHONE_APP_URL ||
    process.env.APP_URL ||
    "https://ati.exacontable.com";
  return raw.replace(/\/$/, "");
}

export const ECUADOR_CITIES = [
  "Quito",
  "Guayaquil",
  "Cuenca",
  "Ambato",
  "Manta",
  "Santo Domingo",
  "Machala",
  "Loja",
  "Riobamba",
  "Ibarra",
  "Durán",
  "Portoviejo",
] as const;

export const HOME_TITLE = `EXA ATI · Facturación electrónica SRI, punto de venta e inventario desde ${precioUsd(PLANES_ATI[0].mensualCentavos)}`;
export const HOME_DESCRIPTION = `Facturación electrónica SRI, descarga de facturas, punto de venta, inventario y asistente IA. Tres planes desde ${precioUsd(PLANES_ATI[0].mensualCentavos)} al mes + IVA. Prueba gratis ${PLAN_UNICO.pruebaDias} días.`;

export const HOME_FAQS = [
  { q: "¿Cuánto cuesta EXA ATI?", a: PLANES_ATI.map((plan) => `${plan.nombre}: ${precioUsd(plan.mensualCentavos)} al mes o ${precioUsd(plan.anualCentavos)} al año, más IVA.`).join(" ") },
  { q: "¿Qué documentos cuentan para el límite?", a: "ATI Básico incluye 30 documentos emitidos al mes, ATI Negocio incluye 100 y ATI Total incluye 200. Las descargas de compras y ventas no consumen este cupo." },
  { q: "¿Cuántas notificaciones por WhatsApp incluye cada plan?", a: "ATI Negocio incluye 100 al mes y ATI Total, 300. ATI Básico no incluye notificaciones por WhatsApp." },
  { q: "¿Necesito firma electrónica?", a: "Sí, el SRI la exige para facturar. La firma se compra aparte con una entidad autorizada." },
  { q: "¿EXA ATI lleva mi contabilidad?", a: "EXA ATI se encarga de la facturación, el inventario y los cobros. Tu contador puede entrar gratis y descargar la información que necesita." },
  { q: "¿Puedo manejar más de un negocio?", a: `Sí. Cada RUC adicional cuesta ${precioUsd(PLAN_UNICO.rucCentavos)} al mes más IVA.` },
  { q: "¿Puedo cancelar cuando quiera?", a: "Sí. Puedes dejar de renovar el plan mensual en cualquier momento y conservar el acceso hasta el fin del periodo pagado." },
  { q: "¿Cómo pago?", a: "Con tarjeta de crédito o débito, o por transferencia bancaria." },
];

export function buildOrganizationJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "EXA ATI",
    alternateName: ["OFSERCONT IA", "exa — Asistente Tributario Inteligente"],
    url: siteUrl,
    logo: `${siteUrl}/exa-ati-on-light.png`,
    description:
      HOME_DESCRIPTION,
    areaServed: {
      "@type": "Country",
      name: "Ecuador",
    },
    availableLanguage: "es",
  };
}

export function buildSoftwareJsonLd(siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "EXA ATI",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    offers: PLANES_ATI.map((plan) => ({
      "@type": "Offer",
      priceCurrency: "USD",
      name: plan.nombre,
      price: (plan.mensualCentavos / 100).toFixed(2),
      url: `${siteUrl}/precios`,
      description: "Precio mensual más IVA",
    })),
    description: HOME_DESCRIPTION,
    url: siteUrl,
    inLanguage: "es-EC",
    audience: {
      "@type": "Audience",
      geographicArea: {
        "@type": "Country",
        name: "Ecuador",
      },
    },
  };
}

export function buildFaqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.a,
      },
    })),
  };
}
