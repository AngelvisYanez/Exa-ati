"use client";

import { useId } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Campo } from "../../_components/operacion";
import { campoClase } from "./ProductoDrawer";

export type Pago = { pagada: boolean | null; vence: string };
export const PAGO_INICIAL: Pago = { pagada: null, vence: "" };
export type CuentaCreada = "CREADA" | "EXISTENTE" | null;

/** Mensaje de lo que falta, o `null`. Sin permiso de Cuentas por pagar no se pregunta. */
export function errorPago({ pagada, vence }: Pago, fecha: string, puede: boolean): string | null {
  if (!puede) return null;
  if (pagada === null) return "Indica si ya pagaste esta factura.";
  if (pagada) return null;
  if (!vence) return "Indica hasta cuándo tienes para pagar.";
  return vence < fecha ? "La fecha de pago no puede ser anterior a la factura." : null;
}

export const cuerpoPago = ({ pagada, vence }: Pago, puede: boolean) => (puede && pagada === false ? { pago: "CREDITO", vence } : { pago: "PAGADA" });

/** Lo que se avisa al terminar, igual para XML y foto. */
export function resultadoCompra(data: { productos: number; sumaStock: boolean; cuentaPorPagar: CuentaCreada }) {
  if (!data.productos) return "Compra marcada como «No es inventario»";
  const cuenta = data.cuentaPorPagar === "CREADA" ? ". Cuenta por pagar creada" : data.cuentaPorPagar === "EXISTENTE" ? ". Ya tenías su cuenta por pagar: no se duplicó" : "";
  return `Costo actualizado en ${data.productos} ${data.productos === 1 ? "producto" : "productos"}${data.sumaStock ? " y stock sumado" : ""}${cuenta}`;
}

export function usePuedeCuentasPorPagar() {
  return useAuth().hasModule("cuentas-por-pagar");
}

export default function PagoCompra({ pago, fecha, onChange }: { pago: Pago; fecha: string; onChange: (pago: Pago) => void }) {
  const ids = useId();
  return (
    <fieldset className="rounded-2xl border border-pos-line p-4">
      <legend className="px-1 text-sm font-semibold">¿Ya pagaste esta factura?</legend>
      {[
        { valor: true, titulo: "Sí, ya está pagada", detalle: "No se registra ninguna deuda ni se mueve tu caja." },
        { valor: false, titulo: "No, la debo", detalle: "Se crea la cuenta por pagar por el total con impuestos." },
      ].map((opcion) => (
        <label key={opcion.titulo} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm">
          <input type="radio" name={`${ids}-pago`} checked={pago.pagada === opcion.valor} onChange={() => onChange({ ...pago, pagada: opcion.valor })} className="mt-0.5 size-4 accent-pos-brand" />
          <span><span className="block font-medium">{opcion.titulo}</span><span className="text-pos-muted">{opcion.detalle}</span></span>
        </label>
      ))}
      {pago.pagada === false && (
        <Campo id={`${ids}-vence`} titulo="Pagar hasta" className="mt-2 sm:max-w-52">
          <input id={`${ids}-vence`} type="date" min={fecha || undefined} value={pago.vence} onChange={(e) => onChange({ ...pago, vence: e.target.value })} className={campoClase} />
        </Campo>
      )}
    </fieldset>
  );
}
