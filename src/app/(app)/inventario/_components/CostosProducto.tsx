"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiFetch";
import { cn } from "@/lib/utils";
import type { CostoProducto } from "@/services/sri-api/compras";
import { botonSecundario, campoClase } from "./ProductoDrawer";
import { leerError } from "../_lib/inventario";

const usd = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const fechaCorta = (fecha: string) => fecha.split("-").reverse().join("/");

/** Último costo sin IVA y registro manual, para lo comprado antes de usar EXA-ATI. */
export default function CostosProducto({ productoId }: { productoId: string }) {
  const ids = useId();
  const [costos, setCostos] = useState<CostoProducto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [costo, setCosto] = useState("");
  const [desde, setDesde] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    apiFetch(`/api/inventario/costos?productoId=${productoId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await leerError(res, "No se pudieron cargar los costos"));
        const { data } = (await res.json()) as { data: CostoProducto[] };
        if (vigente) { setCostos(data); setError(null); }
      })
      .catch((e: unknown) => { if (vigente) setError(e instanceof Error ? e.message : "No se pudieron cargar los costos"); });
    return () => { vigente = false; };
  }, [productoId, version]);

  async function guardar() {
    const valor = costo.trim() ? Number(costo.replace(",", ".")) : NaN;
    if (!(valor >= 0)) return void toast.error("Escribe un costo mayor o igual a 0");
    setGuardando(true);
    try {
      const res = await apiFetch("/api/inventario/costos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productoId, costoUnitario: valor, ...(desde ? { desde } : {}) }),
      });
      if (!res.ok) throw new Error(await leerError(res, "No se pudo registrar el costo"));
      toast.success("Costo registrado");
      setCosto("");
      setVersion((v) => v + 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo registrar el costo");
    } finally {
      setGuardando(false);
    }
  }

  const ultimo = costos?.[0];
  return (
    <div className="mb-4 rounded-[10px] bg-pos-bg p-3">
      <p className="text-sm" aria-live="polite">
        <span className="font-semibold">Costo sin IVA: </span>
        {error ?? (costos === null ? "cargando…" : ultimo ? `${usd.format(ultimo.costoUnitario)} desde el ${fechaCorta(ultimo.fecha)} (${ultimo.origen === "COMPRA" ? "compra" : "manual"})` : "sin registrar")}
      </p>
      {!error && (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <div className="w-32">
            <label htmlFor={`${ids}-costo`} className="mb-1 block text-xs font-medium">Nuevo costo</label>
            <input id={`${ids}-costo`} value={costo} onChange={(e) => setCosto(e.target.value)} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
          </div>
          <div>
            <label htmlFor={`${ids}-desde`} className="mb-1 block text-xs font-medium">Vigente desde (hoy si se omite)</label>
            <input id={`${ids}-desde`} type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={campoClase} />
          </div>
          <button type="button" onClick={guardar} disabled={guardando} className={botonSecundario}>{guardando ? "Guardando…" : "Guardar costo"}</button>
        </div>
      )}
    </div>
  );
}
