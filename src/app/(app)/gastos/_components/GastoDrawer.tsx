"use client";

import { useCallback, useId, useState } from "react";
import { CATEGORIAS_GASTO, PAGADO_CON } from "@/lib/gastos";
import { cn } from "@/lib/utils";
import type { BorradorFoto } from "@/services/sri-api/factura-foto";
import type { FacturaGasto } from "@/services/sri-api/gastos";
import { Campo, MensajeError, enviar, fechaCorta, hoyLocal, mensajeDe, numero, usd, useDatos } from "../../_components/operacion";
import LectorFoto from "../../_components/LectorFoto";
import Drawer from "../../inventario/_components/Drawer";
import { botonPrimario, botonSecundario, campoClase } from "../../inventario/_components/ProductoDrawer";

export default function GastoDrawer({ foto, onClose, onGuardado }: { foto?: File | null; onClose: () => void; onGuardado: (mensaje: string) => void }) {
  const ids = useId();
  const { datos: facturas, error: errorFacturas, cargando } = useDatos<FacturaGasto[]>("/api/gastos/facturas", "No se pudieron cargar las facturas");
  const [form, setForm] = useState({ claveAcceso: "", descripcion: "", categoria: "", total: "", iva: "", fecha: hoyLocal(), proveedor: "", rucProveedor: "", documento: "", pagadoCon: "" });
  const [aviso, setAviso] = useState<string | null>(null);
  const [delSistema, setDelSistema] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const factura = facturas?.find((f) => f.claveAcceso === form.claveAcceso);
  const cambiar = (cambios: Partial<typeof form>) => { setForm((previo) => ({ ...previo, ...cambios })); setError(null); };

  function elegirFactura(claveAcceso: string) {
    const f = facturas?.find((item) => item.claveAcceso === claveAcceso);
    cambiar(f ? { claveAcceso, total: String(f.total), iva: f.iva === null ? "" : String(f.iva), fecha: f.fecha, proveedor: f.proveedor, rucProveedor: "", documento: f.numero }
      : { claveAcceso: "", total: "", iva: "", fecha: hoyLocal(), proveedor: "", rucProveedor: "", documento: "" });
    setAviso(null);
    setDelSistema(null);
  }

  const leida = useCallback((b: BorradorFoto) => {
    setError(null);
    setDelSistema(b.facturaSistema);
    const compro = b.lineas.map((l) => l.descripcion).filter(Boolean).slice(0, 3).join(", ").slice(0, 255);
    setForm((previo) => ({
      ...previo, claveAcceso: "", descripcion: previo.descripcion || compro, total: b.total === null ? "" : String(b.total), iva: b.iva ? String(b.iva) : "",
      fecha: b.fecha || previo.fecha, proveedor: b.proveedor, rucProveedor: b.ruc, documento: b.numero,
    }));
    setAviso(b.facturaSistema ? "Esta factura ya está en Documentos. Usa sus datos exactos en lugar de los de la foto."
      : b.yaRegistrada ? "Esta factura ya está registrada en inventario o como gasto." : `Revisa los datos leídos de la foto antes de guardar.${b.fecha ? "" : " No se distingue la fecha."}`);
  }, []);
  const facturaDelSistema = delSistema ? facturas?.find((f) => f.claveAcceso === delSistema) : undefined;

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
      <LectorFoto<BorradorFoto> url="/api/gastos/foto" inicial={foto} onLeida={leida} className="mb-5" />
      {aviso && (
        <div role="status" className="mb-5 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">
          <p>{aviso}</p>
          {facturaDelSistema && <button type="button" onClick={() => elegirFactura(facturaDelSistema.claveAcceso)} className="mt-1 min-h-11 cursor-pointer font-semibold underline">Usar la factura de Documentos</button>}
          {delSistema && facturas && !facturaDelSistema && <p className="mt-1">No aparece entre las disponibles: ya se registró o tiene más de 90 días.</p>}
        </div>
      )}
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
            <Campo id={`${ids}-r`} titulo="RUC del proveedor (opcional)" ayuda="Con el número, evita registrar la factura dos veces.">
              <input id={`${ids}-r`} value={form.rucProveedor} maxLength={13} inputMode="numeric" onChange={(e) => cambiar({ rucProveedor: e.target.value.trim() })} className={cn(campoClase, "tabular-nums")} />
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
