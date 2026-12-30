import type { Metadata } from "next";
import { PLANES_ATI, PLAN_UNICO, precioUsd } from "./plan-unico";

/** Constantes SEO / GEO Ecuador para marketing EXA ATI. */

export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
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

export const HOME_TITLE = "EXA ATI - Asistente tributario inteligente para no obligados";
export const HOME_DESCRIPTION = "Asistente tributario para no obligados a llevar contabilidad en Ecuador. Emite facturas electrónicas, consulta tus comprobantes del SRI y organiza tus cobros.";

export function marketingPageMetadata(path: string, title: string, description: string): Metadata {
  const socialTitle = path === "/" ? title : `${title} | EXA ATI`;
  const image = {
    url: "/marketing/hero-bg.jpg",
    width: 1280,
    height: 720,
    alt: "EXA ATI",
  };

  return {
    title: path === "/" ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website",
      locale: "es_EC",
      siteName: "EXA ATI",
      url: path,
      title: socialTitle,
      description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [image],
    },
  };
}

export const HOME_FAQS = [
  { q: "¿Para quién es EXA ATI?", a: "EXA ATI está pensado para personas naturales y emprendedores no obligados a llevar contabilidad en Ecuador que necesitan facturar y organizar sus comprobantes y cobros." },
  { q: "¿Qué puedo hacer con el SRI desde EXA ATI?", a: "Puedes emitir facturas electrónicas y consultar y descargar comprobantes de compras y ventas al vincular tu RUC. EXA ATI reúne esa información para que puedas revisar tu actividad tributaria." },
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
      audienceType: "Personas naturales no obligadas a llevar contabilidad",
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
