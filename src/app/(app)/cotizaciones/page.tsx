"use client";

import { useEffect, useId, useState } from "react";
import { AlertTriangle, ChevronRight, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import type { Cotizacion, CotizacionDetalle } from "@/services/sri-api/cotizaciones";
import { Campo, Pagina, fechaCorta, usd, useDatos } from "../_components/operacion";
import { botonPrimario, botonSecundario, campoClase } from "../inventario/_components/ProductoDrawer";
import CotizacionDrawer from "./_components/CotizacionDrawer";
import CotizacionEditor from "./_components/CotizacionEditor";
import EstadoCotizacionBadge from "./_components/EstadoCotizacionBadge";

type Panel = { vista: "detalle"; id: string } | { vista: "editor"; cotizacion: CotizacionDetalle | null };

export default function CotizacionesPage() {
  const id = useId();
  const [termino, setTermino] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const { datos, error, cargando, recargar } = useDatos<Cotizacion[]>(`/api/cotizaciones?${new URLSearchParams({ termino: busqueda })}`, "No se pudieron cargar las cotizaciones");

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(termino.trim()), 250);
    return () => clearTimeout(t);
  }, [termino]);

  const nueva = () => setPanel({ vista: "editor", cotizacion: null });

  return (
    <Pagina titulo="Cotizaciones" descripcion="Ofrece precios a tus clientes y factúralas cuando acepten"
      acciones={<button type="button" onClick={nueva} className={botonPrimario}><Plus className="size-4" aria-hidden /> Nueva cotización</button>}>
      <Campo id={id} titulo="Buscar por cliente, identificación o número" className="sm:max-w-md">
        <input id={id} type="search" value={termino} onChange={(e) => setTermino(e.target.value)} className={campoClase} />
      </Campo>
      <div className="overflow-hidden rounded-2xl border border-pos-line bg-white">
        {cargando ? <div className="p-6"><TableSkeleton rows={5} columns={4} /></div> : error ? (
          <EmptyState icon={<AlertTriangle className="size-5" />} title="No se pudieron cargar las cotizaciones" description={error}
            action={<button type="button" onClick={recargar} className={botonSecundario}>Reintentar</button>} />
        ) : !datos!.length ? (
          <EmptyState icon={<FileText className="size-5" />} title={busqueda ? "Ninguna cotización coincide con la búsqueda" : "Todavía no hay cotizaciones"}
            action={<button type="button" onClick={busqueda ? () => setTermino("") : nueva} className={botonSecundario}>{busqueda ? "Quitar búsqueda" : "Crear la primera"}</button>} />
        ) : (
          <ul className="divide-y divide-pos-line">
            {datos!.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setPanel({ vista: "detalle", id: c.id })} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left text-sm transition-colors hover:bg-pos-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pos-brand/40">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.cliente}</span>
                    <span className="block text-xs text-pos-muted tabular-nums">N.º {c.numero} · {fechaCorta(c.fecha)} · Vence {fechaCorta(c.validaHasta)}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-4">
                    <span className="font-semibold tabular-nums sm:w-24 sm:text-right">{usd.format(c.total)}</span>
                    <EstadoCotizacionBadge estado={c.estado} />
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-pos-muted" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {datos?.length === 100 && <p className="text-sm text-pos-muted">Se muestran las 100 más recientes. Usa la búsqueda para ver otras.</p>}
      {panel?.vista === "detalle" && <CotizacionDrawer key={panel.id} id={panel.id} onClose={() => setPanel(null)} onEditar={(cotizacion) => setPanel({ vista: "editor", cotizacion })} onCambio={(m) => { toast.success(m); recargar(); }} />}
      {panel?.vista === "editor" && <CotizacionEditor cotizacion={panel.cotizacion} onClose={() => setPanel(null)} onGuardada={(guardada, m) => { toast.success(m); recargar(); setPanel({ vista: "detalle", id: guardada }); }} />}
    </Pagina>
  );
}
