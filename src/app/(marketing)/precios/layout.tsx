import type { Metadata } from "next";
import { HOME_DESCRIPTION, getSiteUrl } from "@/lib/marketing";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  title: "Planes y precios de facturación SRI",
  description: HOME_DESCRIPTION,
  alternates: { canonical: `${siteUrl}/precios` },
  openGraph: {
    title: "Planes y precios EXA ATI",
    description: HOME_DESCRIPTION,
    url: `${siteUrl}/precios`,
    locale: "es_EC",
  },
};

export default function PreciosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
