"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleCheck } from "lucide-react";
import { toast } from "sonner";
import { ModuleGate } from "@/components/auth/ModuleGate";
import Topbar from "@/components/layout/Topbar";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/apiFetch";
import { precioUsd } from "@/lib/plan-unico";

const endpoint = "/api/admin/metodos-pago/pagos-en-revision";
type Pago = {
  id: string; cuenta: string; empresa: string; plan: string; periodo: string; adicional: boolean; esperado: number;
  motivo: string | null; transaccion: string | null; fecha: string; otroPago: boolean;
};

const concepto = (p: Pago) => (p.adicional ? `RUC adicional de ${p.empresa}` : `${p.plan} ${p.periodo}`);

function PagosEnRevision() {
  const [pagos, setPagos] = useState<Pago[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [decision, setDecision] = useState<{ pago: Pago; activar: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const res = await apiFetch(endpoint);
      if (!res.ok) throw new Error();
      setPagos((await res.json()).data);
      setFallo(false);
    } catch {
      setFallo(true);
    }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- el estado cambia al terminar la consulta
  useEffect(() => { void cargar(); }, [cargar]);

  async function resolver() {
    if (!decision) return;
    setEnviando(true);
    try {
      const res = await apiFetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: decision.pago.id, activar: decision.activar }),
      });
      const datos = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(datos.message);
      toast.success(decision.activar ? "Pago aceptado. La vigencia quedó extendida." : "Pago cerrado sin activar.");
    } catch (error) {
      toast.error((error instanceof Error && error.message) || "No se pudo resolver el pago.");
    } finally {
      setEnviando(false);
      setDecision(null);
      void cargar();
    }
  }

  return (
    <main className="ui-page flex-1">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-brand-gray-800">Pagos en revisión</h1>
        <p className="mt-1 max-w-prose text-sm text-brand-gray-600">
          Pagos con tarjeta que BENDO cobró por un importe distinto al del plan. El cliente ya pagó, pero su plan no se activa hasta que decidas.
        </p>
      </div>

      {fallo ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          No se pudieron cargar los pagos.
          <Button variant="outline" className="min-h-11" onClick={() => void cargar()}>Reintentar</Button>
        </div>
      ) : !pagos ? (
        <div role="status" aria-label="Cargando pagos" className="space-y-3"><Skeleton className="h-36" /><Skeleton className="h-36" /></div>
      ) : !pagos.length ? (
        <div className="rounded-xl border border-brand-gray-200 bg-white">
          <EmptyState icon={<CircleCheck className="size-5" />} title="No hay pagos en revisión" description="Si BENDO cobra un importe distinto al del plan, el pago aparecerá aquí." />
        </div>
      ) : (
        <ul className="divide-y divide-brand-gray-200 rounded-xl border border-brand-gray-200 bg-white">
          {pagos.map((p) => (
            <li key={p.id} className="space-y-3 p-4">
              <div>
                <h2 className="break-words font-bold text-brand-gray-800">{p.cuenta}</h2>
                <p className="text-sm text-brand-gray-600">{concepto(p)} · {new Date(p.fecha).toLocaleString("es-EC", { timeZone: "America/Guayaquil", dateStyle: "medium", timeStyle: "short" })}</p>
              </div>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                <div><dt className="text-brand-gray-600">Precio del plan</dt><dd className="font-semibold tabular-nums">{precioUsd(p.esperado)}</dd></div>
                <div><dt className="text-brand-gray-600">Motivo</dt><dd className="font-semibold">{p.motivo || "Sin detalle"}</dd></div>
                <div className="min-w-0"><dt className="text-brand-gray-600">Transacción en BENDO</dt><dd className="break-all font-mono text-xs leading-5">{p.transaccion || "Sin número"}</dd></div>
              </dl>
              {p.otroPago && (
                <p className="rounded-lg bg-brand-amber-pale px-3 py-2 text-sm text-amber-800">
                  Después de este pago se aprobó otro por el mismo concepto. Si lo activas, se sumará un periodo más.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button className="min-h-11" onClick={() => setDecision({ pago: p, activar: true })}>{p.adicional ? "Activar el RUC" : "Activar el plan"}</Button>
                <Button className="min-h-11" variant="outline" onClick={() => setDecision({ pago: p, activar: false })}>Cerrar sin activar</Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={decision !== null}
        title={decision?.activar ? "¿Aceptar este pago?" : "¿Cerrar sin activar?"}
        message={!decision ? "" : decision.activar
          ? `Se extenderá ${concepto(decision.pago)} de ${decision.pago.cuenta} por ${decision.pago.adicional || decision.pago.periodo !== "anual" ? "un mes" : "un año"}, con el importe que BENDO cobró. ${decision.pago.motivo ?? ""}`
          : `${decision.pago.cuenta} ya pagó. Cerrar el pago no devuelve el dinero: haz la devolución en BENDO. El cliente podrá volver a pagar.`}
        confirmLabel={decision?.activar ? "Aceptar y activar" : "Cerrar pago"}
        cancelLabel="Volver"
        variant={decision?.activar ? "default" : "danger"}
        loading={enviando}
        onConfirm={() => void resolver()}
        onCancel={() => setDecision(null)}
      />
    </main>
  );
}

export default function PagosEnRevisionPage() {
  const { user } = useAuth();
  return (
    <ModuleGate module="admin.metodos-pago">
      <title>Pagos en revisión - Admin - OFSERCONT IA</title>
      <Topbar title="Pagos en revisión" period="" backLink={{ href: "/administracion/metodos-pago", label: "Métodos" }} />
      {user?.rol === "SUPERADMIN" ? <PagosEnRevision /> : (
        <main className="ui-page flex-1 text-sm">Solo el administrador general de EXA ATI puede ver estos pagos.</main>
      )}
    </ModuleGate>
  );
}
