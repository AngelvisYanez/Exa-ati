"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PLANES_ATI, PLAN_UNICO, precioUsd, purchaseHref, trialRegistrationHref } from "@/lib/plan-unico";
import type { PlanPeriod } from "@/lib/plans";

const funciones = [
  "Descarga automática de facturas de compra y venta",
  "Emisión de documentos electrónicos",
  "Tributario",
  "Punto de venta y control de inventario",
  "Cuentas por cobrar y por pagar",
  "Asistente IA",
];

export default function PreciosPlanes({ titulo = true }: { titulo?: boolean }) {
  const [periodo, setPeriodo] = useState<PlanPeriod>("mensual");
  const anual = periodo === "anual";

  return (
    <section id="planes" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-12 sm:px-6 sm:py-16">
      {titulo && <h2 className="mb-5 text-center text-3xl font-extrabold tracking-tight">Planes EXA ATI</h2>}
      <div role="group" aria-label="Periodo de facturación" className="mx-auto flex w-fit max-w-full gap-1 rounded-full border border-brand-gray-200 bg-white p-1">
        {(["mensual", "anual"] as const).map((opcion) => (
          <button key={opcion} type="button" aria-pressed={periodo === opcion} onClick={() => setPeriodo(opcion)}
            className={`min-h-11 rounded-full px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red sm:px-4 ${periodo === opcion ? "bg-brand-gray-900 text-white" : "text-brand-gray-700"}`}>
            {opcion === "mensual" ? "Mensual" : "Anual"}
            {opcion === "anual" && <span className="ml-2 text-xs">Ahorra 2 meses</span>}
          </button>
        ))}
      </div>
      <div className="mx-auto mt-6 grid max-w-lg gap-4 md:max-w-none md:grid-cols-3">
        {PLANES_ATI.map((plan) => (
          <article key={plan.codigo} className={`flex flex-col rounded-3xl border bg-white p-5 shadow-sm lg:p-7 ${plan.codigo === "ati-negocio" ? "border-brand-red ring-1 ring-brand-red" : "border-brand-gray-200"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold">{plan.nombre}</h2>
              {plan.codigo === "ati-negocio" && <span className="rounded-full bg-brand-red-subtle px-3 py-1 text-xs font-bold text-brand-red">Más elegido</span>}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-brand-gray-600">{plan.descripcion}</p>
            <div aria-live="polite" aria-atomic="true" className="mt-5">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-4xl font-extrabold tabular-nums">{precioUsd(anual ? plan.anualCentavos : plan.mensualCentavos)}</span>
                <span className="font-semibold text-brand-gray-700">/ {anual ? "año" : "mes"} + IVA</span>
              </p>
              <p className="mt-1 text-sm text-brand-gray-600">
                {anual ? "Pagas un año por el precio de 10 meses." : `O ${precioUsd(plan.anualCentavos)} al año + IVA.`}
              </p>
            </div>
            <ul className="mb-5 mt-5 space-y-2 border-y border-brand-gray-200 py-4 text-sm font-bold">
              <li>Hasta {plan.documentos} documentos emitidos al mes</li>
              <li>{plan.whatsapp ? `${plan.whatsapp} notificaciones por WhatsApp al mes, hasta ${plan.whatsappDiario} al día` : "Sin notificaciones por WhatsApp"}</li>
            </ul>
            <ul className="mb-6 flex-1 space-y-3">
              {funciones.map((funcion) => (
                <li key={funcion} className="flex items-start gap-2 text-sm">
                  <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-red" />
                  {funcion}
                </li>
              ))}
            </ul>
            <Link href={purchaseHref(periodo, plan.codigo)}
              aria-label={`Comprar ${plan.nombre} ${periodo}`}
              className="flex min-h-11 items-center justify-center rounded-full bg-brand-red px-4 text-center text-sm font-bold text-white hover:bg-brand-red-bright">
              Comprar {plan.nombre}
            </Link>
            <Link href={trialRegistrationHref(periodo, plan.codigo)}
              aria-label={`Probar ${plan.nombre} gratis ${PLAN_UNICO.pruebaDias} días`}
              className="mt-2 flex min-h-11 items-center justify-center rounded-full border border-brand-gray-200 px-4 text-center text-sm font-bold text-brand-gray-900 hover:border-brand-gray-900">
              Probar gratis {PLAN_UNICO.pruebaDias} días
            </Link>
          </article>
        ))}
      </div>
      <p className="mt-5 text-center text-sm text-brand-gray-600">
        Precios en USD. El IVA se suma al pagar. La firma electrónica se compra aparte.
      </p>
    </section>
  );
}
