"use client";

import { useId, useState } from "react";
import { CATEGORIAS_GASTO, PAGADO_CON } from "@/lib/gastos";
import { cn } from "@/lib/utils";
import type { FacturaGasto } from "@/services/sri-api/gastos";
import { Campo, MensajeError, enviar, fechaCorta, hoyLocal, mensajeDe, numero, usd, useDatos } from "../../_components/operacion";
import Drawer from "../../inventario/_components/Drawer";
import { botonPrimario, botonSecundario, campoClase } from "../../inventario/_components/ProductoDrawer";

export default function GastoDrawer({ onClose, onGuardado }: { onClose: () => void; onGuardado: (mensaje: string) => void }) {
  const ids = useId();
  const { datos: facturas, error: errorFacturas, cargando } = useDatos<FacturaGasto[]>("/api/gastos/facturas", "No se pudieron cargar las facturas");
  const [form, setForm] = useState({ claveAcceso: "", descripcion: "", categoria: "", total: "", iva: "", fecha: hoyLocal(), proveedor: "", documento: "", pagadoCon: "" });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const factura = facturas?.find((f) => f.claveAcceso === form.claveAcceso);
  const cambiar = (cambios: Partial<typeof form>) => { setForm((previo) => ({ ...previo, ...cambios })); setError(null); };

  function elegirFactura(claveAcceso: string) {
    const f = facturas?.find((item) => item.claveAcceso === claveAcceso);
    cambiar(f ? { claveAcceso, total: String(f.total), iva: f.iva === null ? "" : String(f.iva), fecha: f.fecha, proveedor: f.proveedor, documento: f.numero }
      : { claveAcceso: "", total: "", iva: "", fecha: hoyLocal(), proveedor: "", documento: "" });
  }

  async function guardar() {
    if (guardando) return;
    const total = numero(form.total);
    const iva = form.iva.trim() ? numero(form.iva) : 0;
    if (!form.descripcion.trim()) return setError("Escribe en qué se gastó.");
    if (!form.categoria) return setError("Elige una categoría.");
    if (!(total > 0)) return setError("Escribe un total mayor a 0.");
    if (factura && factura.iva === null && !form.iva.trim()) return setError("Esta factura no trae el IVA separado. Escríbelo, o pon 0 si no tiene.");
    if (!(iva >= 0 && iva < total)) return setError("El IVA debe ser menor que el total.");
    if (!form.pagadoCon) return setError("Elige cómo se pagó.");
    setGuardando(true);
    setError(null);
    try {
      await enviar("/api/gastos", "POST", { ...form, claveAcceso: form.claveAcceso || undefined, total, iva }, "No se pudo guardar el gasto");
      onGuardado("Gasto registrado");
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar el gasto"));
      setGuardando(false);
    }
  }

  return (
    <Drawer open onClose={onClose} titulo="Registrar gasto" descripcion="La mercadería para vender va en Inventario → Registrar compra"
      pie={
        <>
          <MensajeError>{error}</MensajeError>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={botonSecundario}>Cancelar</button>
            <button type="button" onClick={guardar} disabled={guardando} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar gasto"}</button>
          </div>
        </>
      }>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id={`${ids}-f`} titulo="Factura recibida (opcional)" className="sm:col-span-2"
          ayuda={errorFacturas ?? (facturas && !facturas.length ? "No hay facturas pendientes de los últimos 90 días." : "Al elegirla se llenan el proveedor, la fecha y el total.")}>
          <select id={`${ids}-f`} value={form.claveAcceso} onChange={(e) => elegirFactura(e.target.value)} disabled={!facturas?.length} className={cn(campoClase, "cursor-pointer")}>
            <option value="">{cargando ? "Cargando facturas…" : "Sin factura del sistema"}</option>
            {facturas?.map((f) => <option key={f.claveAcceso} value={f.claveAcceso}>{f.proveedor} · {fechaCorta(f.fecha)} · {usd.format(f.total)}</option>)}
          </select>
        </Campo>
        <Campo id={`${ids}-d`} titulo="En qué se gastó" className="sm:col-span-2">
          <input id={`${ids}-d`} value={form.descripcion} maxLength={255} onChange={(e) => cambiar({ descripcion: e.target.value })} className={campoClase} />
        </Campo>
        <Campo id={`${ids}-c`} titulo="Categoría">
          <select id={`${ids}-c`} value={form.categoria} onChange={(e) => cambiar({ categoria: e.target.value })} className={cn(campoClase, "cursor-pointer")}>
            <option value="">Elegir…</option>
            {CATEGORIAS_GASTO.map((c) => <option key={c.codigo} value={c.codigo}>{c.nombre}</option>)}
          </select>
        </Campo>
        <Campo id={`${ids}-p`} titulo="Cómo se pagó" ayuda={form.pagadoCon === "CAJA" ? "Se descuenta de tu caja abierta." : undefined}>
          <select id={`${ids}-p`} value={form.pagadoCon} onChange={(e) => cambiar({ pagadoCon: e.target.value })} className={cn(campoClase, "cursor-pointer")}>
            <option value="">Elegir…</option>
            {PAGADO_CON.map((p) => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)}
          </select>
        </Campo>
        <Campo id={`${ids}-t`} titulo="Total con IVA">
          <input id={`${ids}-t`} value={form.total} disabled={!!factura} onChange={(e) => cambiar({ total: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
        </Campo>
        <Campo id={`${ids}-i`} titulo="IVA incluido" ayuda={factura ? "Corrígelo si no coincide con la factura." : "Déjalo vacío si no tiene."}>
          <input id={`${ids}-i`} value={form.iva} onChange={(e) => cambiar({ iva: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
        </Campo>
        <Campo id={`${ids}-h`} titulo="Fecha">
          <input id={`${ids}-h`} type="date" value={form.fecha} max={hoyLocal()} disabled={!!factura} onChange={(e) => cambiar({ fecha: e.target.value })} className={campoClase} />
        </Campo>
        {!factura && (
          <>
            <Campo id={`${ids}-v`} titulo="Proveedor (opcional)">
              <input id={`${ids}-v`} value={form.proveedor} maxLength={255} onChange={(e) => cambiar({ proveedor: e.target.value })} className={campoClase} />
            </Campo>
            <Campo id={`${ids}-n`} titulo="Número de documento (opcional)">
              <input id={`${ids}-n`} value={form.documento} maxLength={30} onChange={(e) => cambiar({ documento: e.target.value })} className={campoClase} />
            </Campo>
          </>
        )}
      </div>
    </Drawer>
  );
}
