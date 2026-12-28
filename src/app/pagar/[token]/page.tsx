import type { Metadata } from "next";
import { CheckCircle2, Clock3, CircleSlash } from "lucide-react";
import BotonPagar from "./BotonPagar";
import Actualizar from "./Actualizar";
import { verLinkPublico } from "@/services/sri-api/links-cobro";

export const metadata: Metadata = { title: "Pago en línea", description: "Paga con tarjeta a través de BENDO.", robots: { index: false, follow: false } };

const usd = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });
const avisos: Record<string, string> = {
  error: "No se pudo abrir la página de pago. Inténtalo otra vez o avisa a la empresa.",
  espera: "La página de pago anterior se está cerrando. Espera unos minutos y vuelve a probar.",
};

export default async function PagarPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ resultado?: string | string[] }> }) {
  const { token } = await params;
  const { resultado } = await searchParams;
  const link = await verLinkPublico(token);
  const aviso = typeof resultado === "string" && Object.hasOwn(avisos, resultado) ? avisos[resultado] : null;

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-pos-bg px-4 py-10 text-pos-ink">
      <section className="w-full max-w-md rounded-2xl border border-pos-line bg-white p-6 sm:p-8">
        {!link ? (
          <Mensaje icono={<CircleSlash className="size-6" aria-hidden />} titulo="Este link no existe" texto="Revisa que esté completo o pide uno nuevo a la empresa." />
        ) : (
          <>
            {link.pruebas && <p role="status" className="mb-4 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">Ambiente de pruebas: no se cobra dinero real.</p>}
            <p className="text-sm text-pos-muted">Pago a</p>
            <h1 className="text-xl font-bold break-words">{link.empresa}</h1>
            <dl className="my-6 border-y border-pos-line py-4">
              {link.documento && <div className="mb-3 flex justify-between gap-4 text-sm"><dt className="text-pos-muted">Documento</dt><dd className="min-w-0 break-words text-right font-medium tabular-nums">{link.documento}</dd></div>}
              <div className="flex items-baseline justify-between gap-4"><dt className="text-sm text-pos-muted">Total</dt><dd className="text-3xl font-bold tabular-nums">{usd.format(link.monto)}</dd></div>
            </dl>
            {link.estado === "PAGADO" ? (
              <Mensaje icono={<CheckCircle2 className="size-6 text-pos-ok" aria-hidden />} titulo="Pago recibido" texto="La empresa ya lo tiene registrado. No necesitas hacer nada más." />
            ) : link.estado === "VERIFICANDO" ? (
              <Mensaje icono={<Clock3 className="size-6 text-pos-warn" aria-hidden />} titulo="Estamos verificando tu pago" texto="No pagues otra vez. La empresa te confirmará el resultado." />
            ) : link.estado === "NO_DISPONIBLE" ? (
              <Mensaje icono={<CircleSlash className="size-6" aria-hidden />} titulo="Este link ya no está disponible" texto="Venció o la empresa lo cambió. Pídele uno nuevo." />
            ) : (
              <>
                {aviso && <p role="status" className="mb-4 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">{aviso}</p>}
                {link.estado === "ABIERTO" && (
                  <div className="mb-4">
                    <Mensaje icono={<Clock3 className="size-6 text-pos-warn" aria-hidden />} titulo="Esperando tu pago" texto="Complétalo en la página de BENDO. Aquí verás la confirmación." />
                  </div>
                )}
                <form method="post" target="_blank" action={`/api/pagos/${token}`}><BotonPagar texto={link.estado === "ABIERTO" ? "Abrir la página de pago" : `Pagar ${usd.format(link.monto)}`} /></form>
                <p className="mt-3 text-center text-xs text-pos-muted">Escribirás los datos de tu tarjeta en la página de BENDO. Al terminar, vuelve aquí.</p>
                <Actualizar />
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function Mensaje({ icono, titulo, texto }: { icono: React.ReactNode; titulo: string; texto: string }) {
  return (
    <div role="status" className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0">{icono}</span>
      <div><p className="font-semibold">{titulo}</p><p className="mt-0.5 text-sm text-pos-muted">{texto}</p></div>
    </div>
  );
}
