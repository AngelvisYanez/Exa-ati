"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { apiFetch } from "@/lib/apiFetch";
import type { CotizacionDetalle } from "@/services/sri-api/cotizaciones";
import { MensajeError, enviar, fechaCorta, mensajeDe, usd, useDatos } from "../../_components/operacion";
import Drawer from "../../inventario/_components/Drawer";
import { botonPrimario, botonSecundario } from "../../inventario/_components/ProductoDrawer";
import { leerError } from "../../inventario/_lib/inventario";
import EstadoCotizacionBadge from "./EstadoCotizacionBadge";

export default function CotizacionDrawer({ id, onClose, onEditar, onCambio }: { id: string; onClose: () => void; onEditar: (cotizacion: CotizacionDetalle) => void; onCambio: (mensaje: string) => void }) {
  const { datos: c, error: errorCarga, recargar } = useDatos<CotizacionDetalle>(`/api/cotizaciones/${id}`, "No se pudo abrir la cotización");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = c && c.estado !== "FACTURADA";

  async function intentar(accion: () => Promise<void>, porDefecto: string) {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try { await accion(); } catch (e) { setError(mensajeDe(e, porDefecto)); } finally { setOcupado(false); }
  }

  const marcar = (estado: "ACEPTADA" | "RECHAZADA" | "ABIERTA", mensaje: string) => intentar(async () => {
    await enviar(`/api/cotizaciones/${id}`, "PATCH", { estado }, "No se pudo cambiar el estado");
    onCambio(mensaje);
    recargar();
  }, "No se pudo cambiar el estado");

  const descargar = () => intentar(async () => {
    const res = await apiFetch(`/api/cotizaciones/${id}/pdf`);
    if (!res.ok) throw new Error(await leerError(res, "No se pudo generar el PDF"));
    const url = URL.createObjectURL(await res.blob());
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `Cotizacion_${c?.numero ?? ""}.pdf`;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "No se pudo generar el PDF");

  return (
    <Drawer key="detalle" open onClose={onClose} titulo={c ? `Cotización ${c.numero}` : "Cotización"} descripcion={c?.cliente}
      pie={
        <>
          <MensajeError>{error ?? errorCarga}</MensajeError>
          {c && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={descargar} disabled={ocupado} className={botonSecundario}><Download className="size-4" aria-hidden /> Descargar PDF</button>
              {editable && <button type="button" onClick={() => onEditar(c)} className={botonSecundario}>Editar</button>}
              {editable && <Link href={`/emitir?tipo=01&cotizacion=${c.id}`} className={botonPrimario}>Facturar</Link>}
            </div>
          )}
        </>
      }>
      {!c ? (errorCarga ? null : <TableSkeleton rows={5} columns={2} />) : (
        <div className="flex flex-col gap-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <EstadoCotizacionBadge estado={c.estado} />
            {c.factura && <span className="text-pos-muted">Factura {c.factura}</span>}
          </div>
          <dl className="grid grid-cols-2 gap-3">
            {[["Fecha", fechaCorta(c.fecha)], ["Válida hasta", fechaCorta(c.validaHasta)], ["Identificación", c.identificacion], ["Correo", c.email], ["Dirección", c.direccion]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="min-w-0"><dt className="text-xs text-pos-muted">{k}</dt><dd className="font-medium break-words">{v}</dd></div>
            ))}
          </dl>
          <ul className="divide-y divide-pos-line rounded-2xl border border-pos-line">
            {c.lineas.map((l, i) => (
              <li key={i} className="flex justify-between gap-3 p-3">
                <span className="min-w-0"><span className="block font-medium break-words">{l.descripcion}</span><span className="text-xs text-pos-muted tabular-nums">{l.cantidad} × {usd.format(l.precioUnitario)}{l.descuento ? ` − ${usd.format(l.descuento)}` : ""}</span></span>
                <span className="shrink-0 font-semibold tabular-nums">{usd.format(l.cantidad * l.precioUnitario - l.descuento)}</span>
              </li>
            ))}
          </ul>
          <dl className="ml-auto w-full max-w-60 tabular-nums">
            {[["Subtotal sin IVA", c.subtotal], ["IVA", c.iva]].map(([k, v]) => <div key={k} className="flex justify-between py-0.5 text-pos-muted"><dt>{k}</dt><dd>{usd.format(Number(v))}</dd></div>)}
            <div className="flex justify-between border-t border-pos-line pt-1 text-base font-bold"><dt>Total</dt><dd>{usd.format(c.total)}</dd></div>
          </dl>
          {c.notas && <div><h3 className="text-xs text-pos-muted">Notas</h3><p className="break-words">{c.notas}</p></div>}
          {editable && (
            <div className="border-t border-pos-line pt-4">
              <h3 className="mb-2 font-semibold">Respuesta del cliente</h3>
              <div className="flex flex-wrap gap-2">
                {c.estado !== "ACEPTADA" && <button type="button" disabled={ocupado} onClick={() => marcar("ACEPTADA", "Cotización aceptada")} className={botonSecundario}>Marcar aceptada</button>}
                {c.estado !== "RECHAZADA" && <button type="button" disabled={ocupado} onClick={() => marcar("RECHAZADA", "Cotización rechazada")} className={botonSecundario}>Marcar rechazada</button>}
                {(c.estado === "ACEPTADA" || c.estado === "RECHAZADA") && <button type="button" disabled={ocupado} onClick={() => marcar("ABIERTA", "Cotización sin respuesta")} className={botonSecundario}>Quitar respuesta</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
