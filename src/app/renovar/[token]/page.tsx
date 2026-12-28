import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleSlash, Clock3 } from "lucide-react";
import Actualizar from "./Actualizar";
import BotonPagar from "./BotonPagar";
import { precioUsd } from "@/lib/plan-unico";
import { verRenovacion } from "@/services/billing/renovacion";

export const metadata: Metadata = { title: "Renovar plan", description: "Paga tu plan de EXA ATI con tarjeta.", robots: { index: false, follow: false } };

const avisos: Record<string, string> = {
  error: "No se pudo abrir la página de pago. Inténtalo otra vez.",
  espera: "La página de pago se está abriendo. Espera unos segundos y vuelve a probar.",
};

export default async function RenovarPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ resultado?: string | string[] }> }) {
  const { token } = await params;
  const { resultado } = await searchParams;
  const plan = await verRenovacion(token);
  const aviso = typeof resultado === "string" && Object.hasOwn(avisos, resultado) ? avisos[resultado] : null;
  const vence = plan && new Date(plan.vence).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil", day: "numeric", month: "long", year: "numeric" });

  return (
    <main id="main-content" className="flex min-h-dvh items-center justify-center bg-pos-bg px-4 py-10 text-pos-ink">
      <section className="w-full max-w-md rounded-2xl border border-pos-line bg-white p-6 sm:p-8">
        {!plan ? (
          <Mensaje icono={<CircleSlash className="size-6" aria-hidden />} titulo="Este link no es válido" texto="Entra a tu cuenta y paga desde Suscripción." enlace />
        ) : (
          <>
            {plan.pruebas && <p role="status" className="mb-4 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">Ambiente de pruebas: no se cobra dinero real.</p>}
            <p className="text-sm text-pos-muted">Plan de {plan.cuenta}</p>
            <h1 className="text-xl font-bold break-words">{plan.plan}</h1>
            <dl className="my-6 space-y-3 border-y border-pos-line py-4">
              <Fila titulo={new Date(plan.vence) > new Date() ? "Vigente hasta" : "Venció el"}>{vence}</Fila>
              {plan.estado !== "RENOVADO" && (
                <>
                  <Fila titulo="Periodo">{plan.periodo === "anual" ? "1 año" : "1 mes"}</Fila>
                  <div className="flex items-baseline justify-between gap-4"><dt className="text-sm text-pos-muted">Total con IVA</dt><dd className="text-3xl font-bold tabular-nums">{precioUsd(plan.total)}</dd></div>
                </>
              )}
            </dl>
            {plan.estado === "RENOVADO" ? (
              <Mensaje icono={<CheckCircle2 className="size-6 text-pos-ok" aria-hidden />} titulo="Tu plan está renovado" texto="Recibimos el pago. No necesitas hacer nada más." enlace />
            ) : plan.estado === "EN_REVISION" ? (
              <Mensaje icono={<Clock3 className="size-6 text-pos-warn" aria-hidden />} titulo="Estamos revisando tu pago" texto="No pagues otra vez. El importe recibido no coincide con el del plan y lo estamos comprobando." />
            ) : plan.estado === "EN_PRUEBA" ? (
              <Mensaje icono={<Clock3 className="size-6" aria-hidden />} titulo="Tu prueba gratis sigue activa" texto={`Podrás pagar tu plan desde el ${vence}.`} enlace />
            ) : plan.estado === "NO_DISPONIBLE" ? (
              <Mensaje icono={<CircleSlash className="size-6" aria-hidden />} titulo="Este link ya no está disponible" texto="Entra a tu cuenta y paga desde Suscripción." enlace />
            ) : (
              <>
                {aviso && <p role="status" className="mb-4 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">{aviso}</p>}
                {plan.estado === "ABIERTO" && (
                  <div className="mb-4">
                    <Mensaje icono={<Clock3 className="size-6 text-pos-warn" aria-hidden />} titulo="Esperando tu pago" texto="Complétalo en la página de BENDO. Aquí verás la confirmación." />
                  </div>
                )}
                <form method="post" target="_blank" action={`/api/billing/bendo/renovar/${token}`}><BotonPagar texto={plan.estado === "ABIERTO" ? "Abrir la página de pago" : `Pagar ${precioUsd(plan.total)}`} /></form>
                <p className="mt-3 text-center text-xs text-pos-muted">Escribirás los datos de tu tarjeta en la página de BENDO. Al terminar, vuelve aquí.</p>
                <p className="mt-3 text-center text-xs text-pos-muted">¿Transferencia u otro periodo? <Link href="/suscripcion" className="font-semibold text-pos-brand hover:underline">Entra a Suscripción</Link></p>
                <Actualizar />
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function Fila({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-4 text-sm"><dt className="text-pos-muted">{titulo}</dt><dd className="font-medium">{children}</dd></div>;
}

function Mensaje({ icono, titulo, texto, enlace }: { icono: React.ReactNode; titulo: string; texto: string; enlace?: boolean }) {
  return (
    <div role="status" className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0">{icono}</span>
      <div>
        <p className="font-semibold">{titulo}</p>
        <p className="mt-0.5 text-sm text-pos-muted">{texto}</p>
        {enlace && <Link href="/suscripcion" className="inline-flex min-h-11 items-center text-sm font-semibold text-pos-brand hover:underline">Ir a mi suscripción</Link>}
      </div>
    </div>
  );
}
