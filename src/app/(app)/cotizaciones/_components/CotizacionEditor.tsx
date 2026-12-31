"use client";

import { useId, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { TIPOS_SIN_CONSUMIDOR_FINAL } from "@/components/comprobantes/identificacion";
import { COD_IVA, LINEA_VACIA, calcTotal, type DetalleItem } from "@/components/emitir/factura-calculos";
import { cn } from "@/lib/utils";
import type { CotizacionDetalle } from "@/services/sri-api/cotizaciones";
import { Campo, MensajeError, enviar, hoyLocal, mensajeDe, numero, usd, useDatos } from "../../_components/operacion";
import Drawer from "../../inventario/_components/Drawer";
import { botonPrimario, botonSecundario, campoClase } from "../../inventario/_components/ProductoDrawer";

type ProductoFila = { id: string; codigo: string; nombre: string; precio_unitario: string | number; iva_porcentaje: string | number };
type Linea = { clave: number; codigo: string; descripcion: string; cantidad: string; precio: string; descuento: string; iva: string };

const lineaVacia = (clave: number): Linea => ({ clave, codigo: "", descripcion: "", cantidad: "1", precio: "", descuento: "", iva: LINEA_VACIA.iva });
const detalleDe = (l: Linea): DetalleItem => ({ codigoPrincipal: l.codigo, descripcion: l.descripcion, cantidad: numero(l.cantidad), precioUnitario: numero(l.precio), descuento: l.descuento.trim() ? numero(l.descuento) : 0, iva: l.iva });
const lineaValida = (l: Linea) => { const d = detalleDe(l); return Boolean(l.codigo) && d.cantidad > 0 && d.precioUnitario > 0 && d.descuento >= 0 && d.descuento <= d.cantidad * d.precioUnitario; };

export default function CotizacionEditor({ cotizacion, onClose, onGuardada }: { cotizacion: CotizacionDetalle | null; onClose: () => void; onGuardada: (id: string, mensaje: string) => void }) {
  const ids = useId();
  const { datos: productos, error: errorProductos } = useDatos<ProductoFila[]>("/api/ecommerce/productos?activo=true", "No se pudieron cargar los productos");
  const [form, setForm] = useState({
    cliente: cotizacion?.cliente ?? "", tipoIdentificacion: cotizacion?.tipoIdentificacion ?? "05", identificacion: cotizacion?.identificacion ?? "",
    email: cotizacion?.email ?? "", direccion: cotizacion?.direccion ?? "", validaHasta: cotizacion?.validaHasta ?? "", notas: cotizacion?.notas ?? "",
  });
  const [lineas, setLineas] = useState<Linea[]>(() => cotizacion
    ? cotizacion.lineas.map((l, i) => ({ clave: i, codigo: l.codigoPrincipal, descripcion: l.descripcion, cantidad: String(l.cantidad), precio: String(l.precioUnitario), descuento: l.descuento ? String(l.descuento) : "", iva: l.iva }))
    : [lineaVacia(0)]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const totales = calcTotal(lineas.filter(lineaValida).map(detalleDe));

  const cambiar = (cambios: Partial<typeof form>) => { setForm((previo) => ({ ...previo, ...cambios })); setError(null); };
  const cambiarLinea = (clave: number, cambios: Partial<Linea>) => { setLineas((previas) => previas.map((l) => (l.clave === clave ? { ...l, ...cambios } : l))); setError(null); };

  function elegirProducto(clave: number, codigo: string) {
    const p = productos?.find((item) => item.codigo === codigo);
    const iva = COD_IVA.find(({ tarifa }) => tarifa === Number(p?.iva_porcentaje))?.value;
    if (p && !iva) return setError(`«${p.nombre}» tiene un IVA que no se puede facturar. Corrígelo en Inventario.`);
    cambiarLinea(clave, p ? { codigo, descripcion: p.nombre, precio: String(Number(p.precio_unitario)), iva } : { codigo: "", descripcion: "", precio: "" });
  }

  async function guardar() {
    if (guardando) return;
    if (!form.cliente.trim()) return setError("Escribe el nombre del cliente.");
    const malas = lineas.flatMap((l, i) => (lineaValida(l) ? [] : [i + 1]));
    if (malas.length) return setError(`Revisa el producto, la cantidad, el precio y el descuento de la línea ${malas.join(", ")}.`);
    setGuardando(true);
    setError(null);
    try {
      const { data } = await enviar<{ data: { id: string; numero: string } }>(cotizacion ? `/api/cotizaciones/${cotizacion.id}` : "/api/cotizaciones", cotizacion ? "PUT" : "POST",
        { ...form, validaHasta: form.validaHasta || undefined, lineas: lineas.map(detalleDe) }, "No se pudo guardar la cotización");
      onGuardada(data.id, cotizacion ? `Cotización ${data.numero} actualizada` : `Cotización ${data.numero} creada`);
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar la cotización"));
      setGuardando(false);
    }
  }

  return (
    <Drawer key="editor" open onClose={onClose} titulo={cotizacion ? `Editar cotización ${cotizacion.numero}` : "Nueva cotización"} descripcion="No es una factura ni se envía al SRI" className="max-w-[720px]"
      pie={
        <>
          <MensajeError>{error}</MensajeError>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm text-pos-muted">Total <span className="text-lg font-bold text-pos-ink tabular-nums">{usd.format(totales.total)}</span></p>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className={botonSecundario}>Cancelar</button>
              <button type="button" onClick={guardar} disabled={guardando} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar cotización"}</button>
            </div>
          </div>
        </>
      }>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo id={`${ids}-c`} titulo="Cliente" className="sm:col-span-2">
          <input id={`${ids}-c`} value={form.cliente} maxLength={300} onChange={(e) => cambiar({ cliente: e.target.value })} className={campoClase} />
        </Campo>
        <Campo id={`${ids}-t`} titulo="Tipo de identificación">
          <select id={`${ids}-t`} value={form.tipoIdentificacion} onChange={(e) => cambiar({ tipoIdentificacion: e.target.value })} className={cn(campoClase, "cursor-pointer")}>
            {TIPOS_SIN_CONSUMIDOR_FINAL.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </Campo>
        <Campo id={`${ids}-i`} titulo="Identificación (opcional)">
          <input id={`${ids}-i`} value={form.identificacion} maxLength={20} onChange={(e) => cambiar({ identificacion: e.target.value })} className={campoClase} />
        </Campo>
        <Campo id={`${ids}-e`} titulo="Correo (opcional)">
          <input id={`${ids}-e`} type="email" value={form.email} maxLength={255} onChange={(e) => cambiar({ email: e.target.value })} className={campoClase} />
        </Campo>
        <Campo id={`${ids}-v`} titulo="Válida hasta" ayuda={cotizacion ? undefined : "Si lo dejas vacío, vale 15 días."}>
          <input id={`${ids}-v`} type="date" min={cotizacion?.fecha ?? hoyLocal()} value={form.validaHasta} onChange={(e) => cambiar({ validaHasta: e.target.value })} className={campoClase} />
        </Campo>
        <Campo id={`${ids}-d`} titulo="Dirección (opcional)" className="sm:col-span-2">
          <input id={`${ids}-d`} value={form.direccion} maxLength={300} onChange={(e) => cambiar({ direccion: e.target.value })} className={campoClase} />
        </Campo>
      </div>

      <h3 className="mt-6 mb-2 font-semibold">Productos y servicios</h3>
      {errorProductos && <p role="alert" className="mb-2 text-sm text-acento">{errorProductos}</p>}
      {productos?.length === 0 && <p className="mb-2 text-sm text-pos-muted">Primero crea tus productos o servicios en Inventario.</p>}
      <ol className="flex flex-col gap-3">
        {lineas.map((l, i) => {
          const p = `${ids}-l${l.clave}`;
          const enCatalogo = productos?.some(({ codigo }) => codigo === l.codigo);
          return (
            <li key={l.clave} className="rounded-2xl border border-pos-line p-3">
              <div className="flex items-end gap-2">
                <Campo id={`${p}-p`} titulo={`Producto ${i + 1}`} className="flex-1">
                  <select id={`${p}-p`} value={l.codigo} onChange={(e) => elegirProducto(l.clave, e.target.value)} className={cn(campoClase, "cursor-pointer")}>
                    <option value="">{productos || errorProductos ? "Elegir…" : "Cargando productos…"}</option>
                    {l.codigo && !enCatalogo && <option value={l.codigo}>{l.descripcion}</option>}
                    {productos?.map((item) => <option key={item.id} value={item.codigo}>{item.nombre} ({item.codigo})</option>)}
                  </select>
                </Campo>
                {lineas.length > 1 && (
                  <button type="button" onClick={() => setLineas((previas) => previas.filter(({ clave }) => clave !== l.clave))} aria-label={`Quitar producto ${i + 1}`} className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-pos-muted hover:bg-pos-bg hover:text-acento focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-brand/40">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Campo id={`${p}-q`} titulo="Cantidad"><input id={`${p}-q`} value={l.cantidad} onChange={(e) => cambiarLinea(l.clave, { cantidad: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} /></Campo>
                <Campo id={`${p}-u`} titulo="Precio sin IVA"><input id={`${p}-u`} value={l.precio} onChange={(e) => cambiarLinea(l.clave, { precio: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} /></Campo>
                <Campo id={`${p}-x`} titulo="Descuento $"><input id={`${p}-x`} value={l.descuento} onChange={(e) => cambiarLinea(l.clave, { descuento: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} /></Campo>
              </div>
              {lineaValida(l) && <p className="mt-2 text-xs text-pos-muted tabular-nums">{COD_IVA.find(({ value }) => value === l.iva)?.label} · Subtotal {usd.format(calcTotal([detalleDe(l)]).sinImp)}</p>}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => setLineas((previas) => [...previas, lineaVacia(Math.max(...previas.map(({ clave }) => clave)) + 1)])} className={cn(botonSecundario, "mt-3")}><Plus className="size-4" aria-hidden /> Agregar producto</button>

      <Campo id={`${ids}-n`} titulo="Notas para el cliente (opcional)" className="mt-5">
        <textarea id={`${ids}-n`} value={form.notas} maxLength={1000} rows={3} onChange={(e) => cambiar({ notas: e.target.value })} className={cn(campoClase, "h-auto py-2")} />
      </Campo>
    </Drawer>
  );
}
