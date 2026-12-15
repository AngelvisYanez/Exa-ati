import { ArrowUpRight, Check, ClipboardList, Download, Users } from "lucide-react";
import { PLANES_ATI, precioUsd } from "@/lib/plan-unico";

const paquetes = [
  { rucs: 10, mensual: 35, anual: 350, porRuc: 350 },
  { rucs: 25, mensual: 75, anual: 750, porRuc: 300, destacado: true },
  { rucs: 50, mensual: 125, anual: 1250, porRuc: 250 },
  { rucs: 100, mensual: 200, anual: 2000, porRuc: 200 },
];

const pasos = [
  { icono: Users, titulo: "Registra los RUC", texto: "Agrega a tus clientes desde el panel de contador." },
  { icono: Download, titulo: "Recibe sus facturas", texto: "EXA ATI descarga las compras y ventas de cada RUC desde el SRI." },
  { icono: ClipboardList, titulo: "Prepara las declaraciones", texto: "Trabaja con la información lista y recibe avisos de lo que falta por WhatsApp." },
];

const incluidos = [
  "Descarga automática de facturas de compra y venta por RUC",
  "Panel con todos tus clientes",
  "Recordatorios de vencimientos del SRI",
  "Módulo tributario para declarar cada RUC",
  "Alertas por WhatsApp de documentos faltantes y no autorizados",
  "Un usuario contador y un asistente",
  "Dos años de historial de XML",
];

const preciosReventa = {
  "ati-basico": 690,
  "ati-negocio": 1090,
  "ati-total": 1590,
} as const;

const dolares = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

function contacto(plan: string) {
  const mensaje = encodeURIComponent(`Hola, quisiera cotizar ${plan} de EXA ATI para contadores.`);
  return `https://wa.me/593978835575?text=${mensaje}`;
}

export default function AccountantPricing() {
  return (
    <section id="contadores" aria-labelledby="planes-contadores" className="scroll-mt-24 border-y border-brand-gray-200 bg-brand-gray-100/70 px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr] lg:items-end lg:gap-12">
          <h2 id="planes-contadores" className="text-3xl font-extrabold tracking-tight text-brand-gray-900 sm:text-4xl">
            Planes para contadores
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-brand-gray-600 sm:text-base">
            Gestiona desde un solo panel las declaraciones de personas naturales no obligadas a llevar contabilidad.
            Elige el paquete por cantidad de RUC.
          </p>
        </div>

        <ol aria-label="Cómo funciona para contadores" className="mt-6 grid gap-4 border-y border-brand-gray-200 py-5 sm:grid-cols-3">
          {pasos.map(({ icono: Icono, titulo, texto }) => (
            <li key={titulo} className="flex items-start gap-3">
              <Icono aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-red" />
              <div>
                <p className="text-sm font-bold text-brand-gray-900">{titulo}</p>
                <p className="mt-1 text-sm leading-relaxed text-brand-gray-600">{texto}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {paquetes.map(({ rucs, mensual, anual, porRuc, destacado }) => {
            const nombre = `Contador ${rucs}`;
            return (
              <article key={rucs} className={`flex flex-col rounded-2xl border p-5 ${destacado ? "border-brand-gray-900 bg-brand-gray-900 text-white" : "border-brand-gray-200 bg-white text-brand-gray-900"}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="text-lg font-extrabold">{nombre}</h3>
                  {destacado && <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-brand-gray-900">Más elegido</span>}
                </div>
                <p className={`mt-1 text-sm ${destacado ? "text-white/80" : "text-brand-gray-600"}`}>Hasta {rucs} RUC</p>
                <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
                  <span className="text-4xl font-extrabold tracking-tight tabular-nums">{dolares.format(mensual)}</span>
                  <span className="text-sm font-semibold">/ mes + IVA</span>
                </p>
                <p className={`mt-1 text-sm ${destacado ? "text-white/80" : "text-brand-gray-600"}`}>O {dolares.format(anual)} al año + IVA</p>
                <p className={`mb-5 mt-2 text-sm font-bold ${destacado ? "text-white" : "text-brand-red"}`}>{precioUsd(porRuc)} por RUC al mes</p>
                <a href={contacto(nombre)} className={`mt-auto inline-flex min-h-11 items-center justify-between gap-2 rounded-full border px-4 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red ${destacado ? "border-white bg-white text-brand-gray-900 hover:bg-brand-gray-100" : "border-brand-gray-300 text-brand-gray-900 hover:border-brand-red hover:text-brand-red"}`}>
                  Cotizar {nombre}
                  <ArrowUpRight aria-hidden className="size-4 shrink-0" />
                </a>
              </article>
            );
          })}
        </div>

        <div className="mt-6 rounded-2xl border border-brand-gray-200 bg-white p-5 sm:p-6">
          <h3 className="text-lg font-extrabold text-brand-gray-900">Todos los paquetes incluyen</h3>
          <ul className="mt-3 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
            {incluidos.map((detalle) => (
              <li key={detalle} className="flex items-start gap-2 text-sm leading-relaxed text-brand-gray-700">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-red" />
                {detalle}
              </li>
            ))}
          </ul>
          <p className="mt-4 border-t border-brand-gray-200 pt-4 text-sm leading-relaxed text-brand-gray-600">
            Puedes añadir RUC al precio por RUC de tu paquete y reemplazar hasta 3 RUC al año.
            Incluye capacitación, soporte y actualizaciones del SRI. EXA ATI no incluye contabilidad.
          </p>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <article className="rounded-2xl border border-brand-gray-200 bg-white p-5 sm:p-6">
            <h3 className="text-xl font-extrabold text-brand-gray-900">Revende planes con facturación</h3>
            <p className="mt-2 text-sm leading-relaxed text-brand-gray-600">
              Contrata un plan de emisión a precio de contador, cobra a tu cliente y conserva la diferencia.
              Precios mensuales en USD más IVA.
            </p>
            <table aria-label="Precios de reventa de planes ATI" className="mt-4 w-full border-collapse text-left text-sm">
              <thead className="text-xs text-brand-gray-600">
                <tr className="border-b border-brand-gray-200">
                  <th scope="col" className="py-2 pr-2">Plan</th>
                  <th scope="col" className="px-1 py-2 text-right">Contador</th>
                  <th scope="col" className="py-2 pl-1 text-right">Público</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-gray-200">
                {PLANES_ATI.map((plan) => (
                  <tr key={plan.codigo}>
                    <th scope="row" className="py-2 pr-2 font-semibold">{plan.nombre}</th>
                    <td className="px-1 py-2 text-right font-bold tabular-nums">{precioUsd(preciosReventa[plan.codigo])}</td>
                    <td className="py-2 pl-1 text-right tabular-nums">{precioUsd(plan.mensualCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>

          <article className="flex flex-col rounded-2xl border border-brand-gray-200 bg-white p-5 sm:p-6">
            <h3 className="text-xl font-extrabold text-brand-gray-900">ATI Declara · Un solo cliente</h3>
            <p className="mt-2 text-sm leading-relaxed text-brand-gray-600">
              Para quien necesita las facturas de compra y venta para declarar y no emite desde EXA ATI.
            </p>
            <p className="mt-4 flex flex-wrap items-baseline gap-x-1.5 text-brand-gray-900">
              <span className="text-4xl font-extrabold tracking-tight tabular-nums">{precioUsd(490)}</span>
              <span className="text-sm font-semibold">/ mes + IVA</span>
            </p>
            <p className="mb-5 mt-1 text-sm text-brand-gray-600">O {dolares.format(49)} al año + IVA</p>
            <a href={contacto("ATI Declara")} className="mt-auto inline-flex min-h-11 w-fit items-center gap-2 rounded-full bg-brand-red px-4 text-sm font-bold text-white transition-colors hover:bg-brand-red-bright focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red">
              Cotizar ATI Declara
              <ArrowUpRight aria-hidden className="size-4" />
            </a>
          </article>
        </div>
      </div>
    </section>
  );
}
