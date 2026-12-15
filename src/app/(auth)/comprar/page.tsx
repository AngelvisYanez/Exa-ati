"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, CreditCard, Landmark } from "lucide-react";
import { toast } from "sonner";
import BrandLogo from "@/components/brand/BrandLogo";
import DatosCuentaFields from "@/components/auth/DatosCuentaFields";
import BankAccountsForPayment from "@/components/billing/BankAccountsForPayment";
import BendoPagoButton from "@/components/billing/BendoPagoButton";
import { apiFetch } from "@/lib/apiFetch";
import {
  PLAN_ATI_RECOMENDADO, PLANES_ATI, PLAN_UNICO, desglosePlanUnico, planAti, precioUsd,
} from "@/lib/plan-unico";
import type { PlanPeriod } from "@/lib/plans";
import { registerSchema, type RegisterInput } from "@/lib/schemas/auth";
import { sriClient } from "@/lib/sriClient";
import { cn } from "@/lib/utils";

type Paso = 1 | 2 | 3;
type PlanAti = (typeof PLANES_ATI)[number];

const PASOS = [
  { n: 1 as const, label: "Plan" },
  { n: 2 as const, label: "Tus datos" },
  { n: 3 as const, label: "Pago" },
];

function precioBase(plan: PlanAti, periodo: PlanPeriod) {
  return periodo === "anual" ? plan.anualCentavos : plan.mensualCentavos;
}

/**
 * Onboarding de compra: elegir plan, crear la cuenta y pagar.
 * La cuenta queda pendiente y se activa al aprobarse el pago; no incluye prueba gratis.
 */
function CompraWizard() {
  const params = useSearchParams();
  const [paso, setPaso] = useState<Paso>(1);
  const [plan, setPlan] = useState<PlanAti>(() => planAti(params.get("plan")) ?? PLAN_ATI_RECOMENDADO);
  const [periodo, setPeriodo] = useState<PlanPeriod>(() => (params.get("periodo") === "anual" ? "anual" : "mensual"));
  const [tarjetaDisponible, setTarjetaDisponible] = useState(false);
  const [bendoDisponible, setBendoDisponible] = useState(false);
  const [pagando, setPagando] = useState(false);
  const [referencia, setReferencia] = useState("");
  const [transferenciaEnviada, setTransferenciaEnviada] = useState(false);

  const { register, handleSubmit, setValue, formState: { errors, isSubmitting } } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { planCodigo: plan.codigo, periodo },
  });

  useEffect(() => {
    setValue("planCodigo", plan.codigo);
    setValue("periodo", periodo);
  }, [plan, periodo, setValue]);

  useEffect(() => {
    let activo = true;
    fetch("/api/billing/payphone/prepare")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!activo || !data) return;
        setTarjetaDisponible(Boolean(data.configured));
        setBendoDisponible(Boolean(data.bendo));
      })
      .catch(() => undefined);
    return () => { activo = false; };
  }, []);

  const base = precioBase(plan, periodo);
  const total = desglosePlanUnico(base).amount;
  const unidad = periodo === "anual" ? "año" : "mes";

  async function crearCuenta(values: RegisterInput) {
    try {
      await sriClient.register(values.email, values.password, "USER", values.nombre, {
        razonSocial: values.razonSocial,
        ruc: values.ruc,
        telefono: values.telefono,
        ciudad: values.ciudad,
        planCodigo: plan.codigo,
        periodo,
        modalidad: "compra",
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo crear la cuenta");
      return;
    }
    try {
      await sriClient.login(values.email, values.password);
    } catch {
      toast.info("Tu cuenta se creó. Inicia sesión para completar el pago.");
      window.location.assign(`/iniciar-sesion?next=${encodeURIComponent(`/suscripcion?periodo=${periodo}`)}`);
      return;
    }
    setPaso(3);
  }

  async function pagar(metodo: "tarjeta" | "transferencia") {
    setPagando(true);
    try {
      const respuesta = await apiFetch("/api/billing/payphone/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCodigo: plan.codigo,
          periodo,
          referenciaBancaria: metodo === "transferencia" ? referencia : undefined,
        }),
      });
      const resultado = await respuesta.json();
      if (!respuesta.ok) throw new Error(resultado.message || "No se pudo iniciar el pago.");
      if (metodo === "tarjeta") {
        const url = new URL(resultado.data.paymentUrl);
        if (url.protocol !== "https:") throw new Error("No se pudo abrir el pago seguro.");
        window.location.assign(url.href);
        return;
      }
      setTransferenciaEnviada(true);
      toast.success("Transferencia registrada para verificación.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo iniciar el pago.");
    } finally {
      setPagando(false);
    }
  }

  function enviarTransferencia(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void pagar("transferencia");
  }

  return (
    <main className="mx-auto w-full max-w-3xl rounded-2xl border border-brand-gray-200 bg-white p-5 sm:p-8">
      <BrandLogo variant="onLight" priority className="mx-auto h-9 w-auto" />
      <h1 className="mt-5 text-center text-2xl font-extrabold">Compra tu plan EXA ATI</h1>
      <p className="mt-2 text-center text-sm text-brand-gray-600">
        Crea tu cuenta y paga tu plan. Tu panel se activa en cuanto se aprueba el pago.
      </p>

      <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Pasos de la compra">
        {PASOS.map(({ n, label }) => (
          <li key={n} aria-current={paso === n ? "step" : undefined}
            className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold sm:text-sm",
              paso === n ? "border-brand-red text-brand-red" : paso > n ? "border-brand-gray-200 text-brand-gray-900" : "border-brand-gray-200 text-brand-gray-400")}>
            <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px]",
              paso > n ? "bg-success text-white" : paso === n ? "bg-brand-red text-white" : "bg-brand-gray-100")}>
              {paso > n ? <Check className="size-3" strokeWidth={3} aria-hidden /> : n}
            </span>
            {label}
          </li>
        ))}
      </ol>

      {paso === 1 && (
        <section className="mt-6 space-y-5" aria-labelledby="titulo-plan">
          <h2 id="titulo-plan" className="text-lg font-bold">Elige tu plan</h2>
          <div role="group" aria-label="Periodo de pago" className="flex w-fit gap-1 rounded-full border border-brand-gray-200 p-1">
            {(["mensual", "anual"] as const).map((opcion) => (
              <button key={opcion} type="button" aria-pressed={periodo === opcion} onClick={() => setPeriodo(opcion)}
                className={cn("min-h-10 rounded-full px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                  periodo === opcion ? "bg-brand-gray-900 text-white" : "text-brand-gray-700")}>
                {opcion === "mensual" ? "Mensual" : "Anual · 2 meses gratis"}
              </button>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Plan">
            {PLANES_ATI.map((opcion) => {
              const elegido = opcion.codigo === plan.codigo;
              return (
                <button key={opcion.codigo} type="button" role="radio" aria-checked={elegido} onClick={() => setPlan(opcion)}
                  className={cn("rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red",
                    elegido ? "border-brand-red ring-1 ring-brand-red" : "border-brand-gray-200 hover:border-brand-gray-400")}>
                  <span className="block font-extrabold">{opcion.nombre}</span>
                  <span className="mt-1 block text-2xl font-extrabold tabular-nums">{precioUsd(precioBase(opcion, periodo))}</span>
                  <span className="block text-xs text-brand-gray-600">por {unidad} + IVA</span>
                  <span className="mt-2 block text-xs text-brand-gray-600">{opcion.documentos} documentos al mes</span>
                </button>
              );
            })}
          </div>
          <p className="rounded-lg bg-brand-gray-50 p-3 text-sm" aria-live="polite">
            {plan.nombre} {periodo}: {precioUsd(base)} + IVA. <strong>Total {precioUsd(total)}</strong> por {unidad}.
          </p>
          <button type="button" onClick={() => setPaso(2)} className="min-h-11 w-full rounded-lg bg-brand-red px-4 font-bold text-white">
            Continuar con mis datos
          </button>
        </section>
      )}

      {paso === 2 && (
        <form onSubmit={handleSubmit(crearCuenta)} className="mt-6 space-y-5" noValidate>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-gray-50 p-3 text-sm">
            <span><strong>{plan.nombre}</strong> · {periodo} · Total {precioUsd(total)}</span>
            <button type="button" onClick={() => setPaso(1)} className="font-bold text-brand-red underline">Cambiar plan</button>
          </div>
          <DatosCuentaFields register={register} errors={errors} />
          <button type="submit" disabled={isSubmitting} className="min-h-11 w-full rounded-lg bg-brand-red px-4 font-bold text-white disabled:opacity-60">
            {isSubmitting ? "Creando cuenta…" : "Continuar al pago"}
          </button>
        </form>
      )}

      {paso === 3 && (
        <section className="mt-6 space-y-5" aria-labelledby="titulo-pago">
          <h2 id="titulo-pago" className="text-lg font-bold">Paga tu plan</h2>
          <p className="rounded-lg bg-brand-gray-50 p-3 text-sm">
            {plan.nombre} {periodo}: {precioUsd(base)} + IVA. <strong>Total {precioUsd(total)}</strong>.
          </p>
          {transferenciaEnviada ? (
            <div role="status" className="space-y-3 rounded-xl border border-brand-gray-200 p-4 text-sm">
              <p className="font-bold">Recibimos tu transferencia para verificación.</p>
              <p>Tu plan se activa cuando administración confirme el pago. Te avisaremos por correo.</p>
              <Link href="/suscripcion" className="inline-flex min-h-11 items-center rounded-lg bg-brand-red px-4 font-bold text-white">
                Ver estado de mi suscripción
              </Link>
            </div>
          ) : (
            <>
              {bendoDisponible && (
                <BendoPagoButton planCodigo={plan.codigo} periodo={periodo} etiqueta={`Pagar ${precioUsd(total)} con tarjeta`} />
              )}
              {tarjetaDisponible && !bendoDisponible && (
                <button type="button" disabled={pagando} onClick={() => void pagar("tarjeta")}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-red px-4 font-bold text-white disabled:opacity-60">
                  <CreditCard className="size-4" aria-hidden />
                  {pagando ? "Abriendo pago seguro…" : `Pagar ${precioUsd(total)} con tarjeta`}
                </button>
              )}
              <details className="rounded-xl border border-brand-gray-200 p-4" open={!tarjetaDisponible && !bendoDisponible}>
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <Landmark className="size-4" aria-hidden /> Pagar por transferencia bancaria
                </summary>
                <div className="mt-4 space-y-3">
                  <BankAccountsForPayment />
                  <form className="space-y-3" onSubmit={enviarTransferencia}>
                    <label className="block text-sm font-semibold">
                      Referencia o número de comprobante
                      <input className="mt-1 block h-11 w-full rounded-lg border border-brand-gray-200 px-3 text-base sm:text-sm"
                        required minLength={4} maxLength={100} value={referencia}
                        onChange={(event) => setReferencia(event.target.value)} />
                    </label>
                    <button type="submit" disabled={pagando} className="min-h-11 w-full rounded-lg border border-brand-gray-900 px-4 font-bold disabled:opacity-60">
                      Enviar transferencia a verificación
                    </button>
                  </form>
                </div>
              </details>
              <p className="text-xs text-brand-gray-500">
                Tu cuenta ya está creada. Si prefieres pagar después, entra a{" "}
                <Link href="/suscripcion" className="font-bold underline">Suscripción</Link> cuando quieras.
              </p>
            </>
          )}
        </section>
      )}

      {paso < 3 && (
        <div className="mt-5 space-y-2 text-center text-sm text-brand-gray-600">
          <p>
            ¿Quieres probar antes de comprar?{" "}
            <Link href={`/registro?periodo=${periodo}&plan=${plan.codigo}`} className="font-bold text-brand-red underline">
              Prueba gratis {PLAN_UNICO.pruebaDias} días
            </Link>
          </p>
          <p>
            ¿Ya tienes cuenta? <Link href="/iniciar-sesion?next=/suscripcion" className="font-bold text-brand-red underline">Inicia sesión</Link>
          </p>
        </div>
      )}
    </main>
  );
}

export default function ComprarPage() {
  return <Suspense fallback={<p role="status">Cargando compra…</p>}><CompraWizard /></Suspense>;
}
