"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import BrandLogo from "@/components/brand/BrandLogo";
import DatosCuentaFields from "@/components/auth/DatosCuentaFields";
import { PLAN_ATI_RECOMENDADO, PLANES_ATI, PLAN_UNICO, planAti, purchaseHref } from "@/lib/plan-unico";
import { registerSchema, type RegisterInput } from "@/lib/schemas/auth";
import { sriClient } from "@/lib/sriClient";

const SELECT_CLASS = "mt-1 h-11 w-full rounded-lg border border-brand-gray-200 bg-white px-3 text-base sm:text-sm text-brand-gray-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-red";

/** Prueba gratis: acceso inmediato sin tarjeta. La compra de un plan vive en /comprar. */
function PruebaGratisForm() {
  const params = useSearchParams();
  const periodo = params.get("periodo") === "anual" ? "anual" : "mensual";
  const [plan, setPlan] = useState(() => planAti(params.get("plan")) ?? PLAN_ATI_RECOMENDADO);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { planCodigo: plan.codigo, periodo },
  });

  async function crearCuenta(values: RegisterInput) {
    try {
      await sriClient.register(values.email, values.password, "USER", values.nombre, {
        razonSocial: values.razonSocial,
        ruc: values.ruc,
        telefono: values.telefono,
        ciudad: values.ciudad,
        planCodigo: plan.codigo,
        periodo,
        modalidad: "prueba",
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo crear la cuenta");
      return;
    }
    try {
      await sriClient.login(values.email, values.password);
      window.location.assign("/panel");
    } catch {
      window.location.assign("/iniciar-sesion?next=/panel");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl rounded-2xl border border-brand-gray-200 bg-white p-5 sm:p-8">
      <BrandLogo variant="onLight" priority className="mx-auto h-9 w-auto" />
      <h1 className="mt-5 text-center text-2xl font-extrabold">Prueba EXA ATI gratis</h1>
      <p className="mt-2 text-center text-sm text-brand-gray-600">
        {PLAN_UNICO.pruebaDias} días gratis, sin tarjeta. Al terminar la prueba eliges si compras tu plan.
      </p>
      <form onSubmit={handleSubmit(crearCuenta)} className="mt-6 space-y-5" noValidate>
        <label className="block text-sm font-semibold">
          Plan que quieres probar
          <select className={SELECT_CLASS} value={plan.codigo}
            onChange={(event) => setPlan(planAti(event.target.value) ?? PLAN_ATI_RECOMENDADO)}>
            {PLANES_ATI.map((opcion) => <option key={opcion.codigo} value={opcion.codigo}>{opcion.nombre}</option>)}
          </select>
        </label>
        <DatosCuentaFields register={register} errors={errors} />
        <button type="submit" disabled={isSubmitting} className="min-h-11 w-full rounded-lg bg-brand-red px-4 font-bold text-white disabled:opacity-60">
          {isSubmitting ? "Creando cuenta…" : "Empezar la prueba gratis"}
        </button>
      </form>
      <div className="mt-5 space-y-2 text-center text-sm text-brand-gray-600">
        <p>
          ¿Prefieres activar tu plan ya?{" "}
          <Link href={purchaseHref(periodo, plan.codigo)} className="font-bold text-brand-red underline">Compra tu plan</Link>
        </p>
        <p>
          ¿Ya tienes cuenta? <Link href="/iniciar-sesion" className="font-bold text-brand-red underline">Inicia sesión</Link>
        </p>
      </div>
    </main>
  );
}

export default function RegistroPage() {
  return <Suspense fallback={<p role="status">Cargando registro…</p>}><PruebaGratisForm /></Suspense>;
}
