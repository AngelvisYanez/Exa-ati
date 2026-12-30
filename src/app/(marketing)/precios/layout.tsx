import { marketingPageMetadata } from "@/lib/marketing";
import { PLANES_ATI, PLAN_UNICO, precioUsd } from "@/lib/plan-unico";

export const metadata = marketingPageMetadata(
  "/precios",
  "Planes y precios de facturación electrónica SRI",
  `Compara los planes de EXA ATI para facturar en Ecuador desde ${precioUsd(PLANES_ATI[0].mensualCentavos)} al mes más IVA. Prueba gratis durante ${PLAN_UNICO.pruebaDias} días.`,
);

export default function PreciosLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
