"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiFetch";
import { PLAN_UNICO, planAti, esSuscripcionAti, desglosePlanUnico, precioUsd } from "@/lib/plan-unico";
import { getPlanPrice, type PlanPeriod } from "@/lib/plans";
import { useAuth } from "@/contexts/AuthContext";
import BankAccountsForPayment from "@/components/billing/BankAccountsForPayment";
import BendoPagoButton from "@/components/billing/BendoPagoButton";
import EquipoSuscripcion from "@/components/billing/EquipoSuscripcion";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type Plan = { codigo: string; nombre: string; precioMensual: number; precioAnual: number | null; moneda: string };
type Empresa = { id: string; nombre: string; ruc: string; vence: string | null };
type Cuenta = { periodo: PlanPeriod; propietario: string | null; origen: string | null; estado: string; vence: string | null };
type Pago = { id: string; estado: string; referencia: string; importe: number };
type Consumos = { emision: number; whatsapp: number };

function fechaLocal(value: string) {
  return new Date(value).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil" });
}

function SuscripcionContent() {
  const params = useSearchParams();
  const { user } = useAuth();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [consumos, setConsumos] = useState<Consumos | null>(null);
  const [configurado, setConfigurado] = useState(false);
  const [bendo, setBendo] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [periodo, setPeriodo] = useState<PlanPeriod>(() => params.get("periodo") === "anual" ? "anual" : "mensual");
  const [empresa, setEmpresa] = useState("");
  const [referencia, setReferencia] = useState("");
  const [pendiente, setPendiente] = useState(false);
  const [guardandoEmpresa, setGuardandoEmpresa] = useState(false);

  useEffect(() => {
    let active = true;
    async function cargar() {
      try {
        const response = await apiFetch("/api/billing/payphone/prepare?cuenta=1");
        const data = await response.json();
        if (!response.ok) throw new Error(data.message);
        if (!active) return;
        setPlan(data.plans[0] ?? null);
        setCuenta(data.cuenta ?? null);
        setConfigurado(data.configured);
        setBendo(Boolean(data.bendo));
        setPagos(data.pagos ?? []);
        setConsumos(data.consumos ?? null);
        if (!params.has("periodo")) setPeriodo(data.cuenta?.periodo === "anual" ? "anual" : "mensual");
        if (esSuscripcionAti(data.plans[0]?.codigo) && user?.id === data.cuenta?.propietario) {
          const respuesta = await apiFetch("/api/billing/empresas");
          if (respuesta.ok && active) setEmpresas((await respuesta.json()).data);
        }
      } catch {
        if (active) toast.error("No se pudo cargar tu suscripción.");
      } finally {
        if (active) setCargando(false);
      }
    }
    void cargar();
    return () => { active = false; };
  }, [params, user?.id]);

  if (cargando) return <p className="p-6" role="status">Cargando suscripción…</p>;
  if (!plan) return <p className="p-6" role="alert">No se pudo cargar tu suscripción.</p>;
  const planActual = plan;
  const esPlanUnico = esSuscripcionAti(plan.codigo);
  const planPublicado = planAti(plan.codigo);
  const oferta = planPublicado ?? PLAN_UNICO;
  const esPropietario = cuenta?.propietario ? cuenta.propietario === user?.id : !esPlanUnico;
  const prueba = cuenta?.origen === "prueba" && cuenta.vence && new Date(cuenta.vence) > new Date();
  const puedeAgregar = esPlanUnico && esPropietario && cuenta?.estado === "activo" &&
    cuenta.origen !== "prueba" && cuenta.vence && new Date(cuenta.vence) > new Date();
  const base = empresa ? PLAN_UNICO.rucCentavos : periodo === "anual" ? oferta.anualCentavos : oferta.mensualCentavos;
  const total = desglosePlanUnico(base).amount;

  async function pagar(metodo: "tarjeta" | "transferencia") {
    setPendiente(true);
    try {
      const respuesta = await apiFetch("/api/billing/payphone/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCodigo: planActual.codigo, periodo,
          empresaId: empresa || undefined,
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
      setPagos((prev) => [{ id: resultado.data.pagoId, estado: "pendiente",
        referencia: referencia.trim().toUpperCase(), importe: resultado.data.amountCents }, ...prev]);
      setReferencia("");
      toast.success("Transferencia registrada para verificación.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo iniciar el pago.");
    } finally {
      setPendiente(false);
    }
  }

  async function agregarEmpresa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setGuardandoEmpresa(true);
    try {
      const respuesta = await apiFetch("/api/billing/empresas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre: fields.get("nombre"), ruc: fields.get("ruc") }),
      });
      const resultado = await respuesta.json();
      if (!respuesta.ok) throw new Error(resultado.message);
      const lista = await apiFetch("/api/billing/empresas");
      if (lista.ok) setEmpresas((await lista.json()).data);
      setEmpresa(resultado.data.id);
      form.reset();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo agregar el RUC.");
    } finally {
      setGuardandoEmpresa(false);
    }
  }

  return (
    <main className="ui-page mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold">Suscripción</h1>
        <p className="mt-1 text-sm text-brand-gray-600">{plan.nombre}</p>
        {cuenta?.estado === "pendiente" && <p role="status" className="mt-2 text-sm font-semibold">Completa el pago para activar tu plan. Tu panel se habilita en cuanto se apruebe.</p>}
        {prueba && cuenta?.vence && <p className="mt-2 text-sm font-semibold">Tu prueba gratis termina el {fechaLocal(cuenta.vence)}.</p>}
        {!prueba && cuenta?.vence && <p className="mt-2 text-sm">Vigencia del plan base hasta el {fechaLocal(cuenta.vence)}.</p>}
        {params.get("resultado") === "cancelado" && <p role="status" className="mt-2 text-sm">El pago se canceló. Puedes intentarlo de nuevo.</p>}
      </div>
      {planPublicado && consumos && (
        <Card className="space-y-2 p-5">
          <h2 className="font-bold">Consumo del mes</h2>
          <p className="text-sm">{consumos.emision} de {planPublicado.documentos} documentos emitidos.</p>
          <p className="text-sm">{planPublicado.whatsapp
            ? `${consumos.whatsapp} de ${planPublicado.whatsapp} notificaciones por WhatsApp.`
            : "Tu plan no incluye notificaciones por WhatsApp."}</p>
        </Card>
      )}
      {esPropietario && (
        <>
          {!prueba && <Card className="space-y-4 p-5">
            <h2 className="text-lg font-bold">Pagar suscripción</h2>
            {puedeAgregar && empresas.length > 0 && (
              <label className="block text-sm font-semibold">
                Concepto del pago
                <select className="mt-1 block min-h-11 w-full rounded-md border px-2" value={empresa} onChange={(event) => setEmpresa(event.target.value)}>
                  <option value="">Plan base</option>
                  {empresas.map((item) => <option key={item.id} value={item.id}>{item.nombre} · {item.ruc}</option>)}
                </select>
              </label>
            )}
            {!empresa && (
              <label className="block text-sm font-semibold">
                Periodo
                <select className="mt-1 block min-h-11 w-full rounded-md border px-2" value={periodo}
                  onChange={(event) => setPeriodo(event.target.value === "anual" ? "anual" : "mensual")}>
                  <option value="mensual">Mensual</option>
                  <option value="anual">Anual</option>
                </select>
              </label>
            )}
            {esPlanUnico ? (
              <p className="text-sm" aria-live="polite">
                {precioUsd(base)} + IVA por {empresa || periodo === "mensual" ? "mes" : "año"}. <strong>Total {precioUsd(total)} con IVA.</strong>
              </p>
            ) : (
              <p className="font-bold">{new Intl.NumberFormat("es-EC", { style: "currency", currency: plan.moneda }).format(getPlanPrice(plan, periodo))}</p>
            )}
            {bendo && esPlanUnico && (
              <BendoPagoButton planCodigo={planActual.codigo} periodo={empresa ? "mensual" : periodo}
                empresaId={empresa || undefined} etiqueta={`Pagar ${precioUsd(total)} con tarjeta`}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-red px-4 font-bold text-white disabled:opacity-60" />
            )}
            {configurado && !(bendo && esPlanUnico) && <Button type="button" disabled={pendiente} onClick={() => void pagar("tarjeta")}>Pagar con tarjeta</Button>}
            <details className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm font-bold">Pagar por transferencia bancaria</summary>
              <div className="mt-3 space-y-3">
                <BankAccountsForPayment />
                {esPlanUnico && (
                  <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void pagar("transferencia"); }}>
                    <label className="block text-sm font-semibold">
                      Referencia bancaria
                      <input className="mt-1 block min-h-11 w-full rounded-md border px-2" required minLength={4} maxLength={100}
                        value={referencia} onChange={(event) => setReferencia(event.target.value)} />
                    </label>
                    <Button type="submit" variant="outline" disabled={pendiente}>Enviar a verificación</Button>
                  </form>
                )}
              </div>
            </details>
            {esPlanUnico && <p className="text-sm text-brand-gray-600">La renovación es manual. Tu acceso continúa hasta el fin del periodo pagado.</p>}
          </Card>}
          {pagos.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-2 font-bold">Transferencias registradas</h2>
              <ul className="space-y-2 text-sm">
                {pagos.map((pago) => <li key={pago.id} className="break-words">{pago.referencia} · {precioUsd(pago.importe)} · {pago.estado}</li>)}
              </ul>
            </Card>
          )}
          {esPlanUnico && (
            <Card className="space-y-3 p-5">
              <h2 className="font-bold">RUC adicionales</h2>
              <p className="text-sm">{precioUsd(PLAN_UNICO.rucCentavos)} al mes + IVA por RUC.</p>
              {empresas.length > 0 && <ul className="space-y-2 text-sm">{empresas.map((item) => (
                <li key={item.id}>{item.nombre} · {item.ruc} · {item.vence && new Date(item.vence) > new Date() ? `Vigente hasta ${fechaLocal(item.vence)}` : "Pendiente de pago"}</li>
              ))}</ul>}
              {puedeAgregar ? (
                <form className="grid gap-3 sm:grid-cols-2" onSubmit={agregarEmpresa}>
                  <label className="text-sm font-semibold">Empresa<input name="nombre" className="mt-1 block min-h-11 w-full rounded-md border px-2" required minLength={2} maxLength={255} /></label>
                  <label className="text-sm font-semibold">RUC<input name="ruc" className="mt-1 block min-h-11 w-full rounded-md border px-2" required inputMode="numeric" pattern="[0-9]{13}" /></label>
                  <Button type="submit" variant="outline" disabled={guardandoEmpresa}>Agregar RUC</Button>
                </form>
              ) : <p className="text-sm text-brand-gray-600">Activa el plan base para agregar un RUC.</p>}
            </Card>
          )}
          {esPlanUnico && <EquipoSuscripcion />}
        </>
      )}
    </main>
  );
}

export default function SuscripcionPage() {
  return <Suspense fallback={<p role="status">Cargando suscripción…</p>}><SuscripcionContent /></Suspense>;
}
