"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";
import { toleranciaLineas } from "@/lib/tolerancia-lineas";
import { cn } from "@/lib/utils";
import type { LineaCompra } from "@/services/sri-api/compras";
import type { BorradorFoto, LineaFoto } from "@/services/sri-api/factura-foto";
import LectorFoto from "../../_components/LectorFoto";
import { Campo, MensajeError, enviar, hoyLocal, mensajeDe, numero, usd } from "../../_components/operacion";
import { productoDesdeApi, type Categoria, type Producto } from "../_lib/inventario";
import { CrearProducto, OMITIR, unidadesValidas } from "./ComprasDrawer";
import Drawer from "./Drawer";
import PagoCompra, { PAGO_INICIAL, cuerpoPago, errorPago, resultadoCompra, usePuedeCuentasPorPagar, type CuentaCreada } from "./PagoCompra";
import { botonPrimario, botonSecundario, campoClase } from "./ProductoDrawer";

type Borrador = Omit<BorradorFoto, "lineas"> & { lineas: (LineaFoto & { sugerencia: LineaCompra["sugerencia"] })[] };
type Linea = { clave: number; codigo: string; descripcion: string; cantidad: string; costo: string; ivaPorcentaje: number; destino: string; unidades: string };

interface CompraFotoProps {
  foto?: File | null;
  categorias: Categoria[];
  onClose: () => void;
  onVolver: () => void;
  onDelSistema: (claveAcceso: string) => void;
  onRegistrada: (mensaje: string) => void;
}

const vacia = { ruc: "", proveedor: "", numero: "", fecha: "", iva: "", total: "" };
let siguiente = 0;
const lineaVacia = (): Linea => ({ clave: ++siguiente, codigo: "", descripcion: "", cantidad: "1", costo: "", ivaPorcentaje: 15, destino: "", unidades: "1" });

export default function CompraFoto({ foto, categorias, onClose, onVolver, onDelSistema, onRegistrada }: CompraFotoProps) {
  const ids = useId();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [doc, setDoc] = useState(vacia);
  const [lineas, setLineas] = useState<Linea[] | null>(null);
  const [previa, setPrevia] = useState<{ facturaSistema: string | null; yaRegistrada: boolean } | null>(null);
  const [sumarStock, setSumarStock] = useState<boolean | null>(null);
  const [pago, setPago] = useState(PAGO_INICIAL);
  const puedeCredito = usePuedeCuentasPorPagar();
  const [creando, setCreando] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    apiFetch("/api/ecommerce/productos?activo=true")
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const { data } = (await res.json()) as { data: Record<string, unknown>[] };
        if (vigente) setProductos(data.map(productoDesdeApi).filter((p) => p.tipo === "producto"));
      })
      .catch(() => { if (vigente) setError("No se pudieron cargar tus productos. Cierra este panel y vuelve a abrirlo."); });
    return () => { vigente = false; };
  }, []);

  const leida = useCallback((b: Borrador) => {
    setError(null);
    setPrevia(b);
    setPago(PAGO_INICIAL);
    setDoc({ ruc: b.ruc, proveedor: b.proveedor, numero: b.numero, fecha: b.fecha, iva: b.iva === null ? "" : String(b.iva), total: b.total === null ? "" : String(b.total) });
    setLineas(b.lineas.length ? b.lineas.map((l) => ({
      clave: ++siguiente, codigo: l.codigo, descripcion: l.descripcion, cantidad: l.cantidad === null ? "" : String(l.cantidad), costo: l.importe === null ? "" : String(l.importe),
      ivaPorcentaje: l.ivaPorcentaje ?? 15, destino: l.sugerencia ? l.sugerencia.productoId ?? OMITIR : "",
      unidades: l.sugerencia?.productoId && l.sugerencia.unidades > 0 ? String(l.sugerencia.unidades) : l.cantidad === null ? "" : String(l.cantidad),
    })) : [lineaVacia()]);
  }, []);

  const cambiar = (cambios: Partial<typeof vacia>) => { setDoc((previo) => ({ ...previo, ...cambios })); setError(null); };
  const editar = (clave: number, cambios: Partial<Linea>) => { setLineas((previas) => previas!.map((l) => (l.clave === clave ? { ...l, ...cambios } : l))); setError(null); };

  const suma = (lineas ?? []).reduce((total, l) => total + (numero(l.costo) || 0), 0);
  const iva = doc.iva.trim() ? numero(doc.iva) : 0;
  const base = numero(doc.total) - iva;
  const descuadre = lineas && Number.isFinite(base) && Math.abs(suma - base) > toleranciaLineas(lineas.length);
  const conProducto = (lineas ?? []).filter(({ destino }) => destino && destino !== OMITIR).length;

  /** Sirve para precios impresos con IVA, descuentos globales y otros cargos: reparte la diferencia según el valor de cada línea. */
  function ajustar() {
    setLineas(lineas!.map((l) => ({ ...l, costo: String(Number((((numero(l.costo) || 0) * base) / suma).toFixed(4))) })));
  }

  async function guardar() {
    if (!lineas || guardando) return;
    if (!/^\d{13}$/.test(doc.ruc)) return setError("El RUC del proveedor debe tener 13 dígitos.");
    if (!doc.proveedor.trim() || !doc.numero.trim() || !doc.fecha) return setError("Completa el proveedor, el número y la fecha.");
    if (!(numero(doc.total) > 0) || !(iva >= 0)) return setError("Revisa el total y el IVA.");
    const mal = lineas.findIndex((l) => !l.descripcion.trim() || !(numero(l.cantidad) > 0) || !(numero(l.costo) >= 0));
    if (mal >= 0) return setError(`Completa la descripción, la cantidad y el costo de la línea ${mal + 1}.`);
    const sinAsignar = lineas.findIndex((l) => !l.destino);
    if (sinAsignar >= 0) return setError(`Elige un producto o «No es inventario» en la línea ${sinAsignar + 1}.`);
    const sinUnidades = lineas.findIndex((l) => l.destino !== OMITIR && !unidadesValidas(l.unidades));
    if (sinUnidades >= 0) return setError(`Revisa las unidades de la línea ${sinUnidades + 1}: mayores a 0 y con hasta 2 decimales.`);
    if (descuadre) return setError(`Las líneas suman ${usd.format(suma)} y la factura sin IVA suma ${usd.format(base)}. Corrige el dato que no coincide.`);
    if (conProducto && sumarStock === null) return setError("Elige si la compra suma al stock o solo registra el costo.");
    const faltaPago = conProducto ? errorPago(pago, doc.fecha, puedeCredito) : null;
    if (faltaPago) return setError(faltaPago);
    setGuardando(true);
    setError(null);
    try {
      const { data } = await enviar<{ data: { productos: number; sumaStock: boolean; cuentaPorPagar: CuentaCreada } }>("/api/inventario/compras/foto", "PUT", {
        ...doc, iva, total: numero(doc.total), sumarStock: sumarStock ?? false, ...cuerpoPago(pago, puedeCredito),
        lineas: lineas.map((l) => ({
          codigo: l.codigo, descripcion: l.descripcion, cantidad: numero(l.cantidad), costoTotal: numero(l.costo),
          ...(l.destino === OMITIR ? { productoId: null } : { productoId: l.destino, unidades: numero(l.unidades) }),
        })),
      }, "No se pudo registrar la compra");
      onRegistrada(resultadoCompra(data));
    } catch (e) {
      setError(mensajeDe(e, "No se pudo registrar la compra"));
      setGuardando(false);
    }
  }

  const texto = (campo: keyof typeof vacia, titulo: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}, ayuda?: string) => (
    <Campo id={`${ids}-${campo}`} titulo={titulo} ayuda={ayuda}>
      <input id={`${ids}-${campo}`} value={doc[campo]} onChange={(e) => cambiar({ [campo]: e.target.value })} {...extra} className={cn(campoClase, "tabular-nums")} />
    </Campo>
  );

  return (
    <Drawer key="foto" open onClose={onClose} titulo="Compra desde una foto" descripcion="Para facturas y notas de venta que no tienes en XML"
      pie={
        <>
          <MensajeError>{error}</MensajeError>
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={onVolver} className={botonSecundario}><ArrowLeft className="size-4" aria-hidden /> Volver</button>
            {lineas && !previa?.facturaSistema && !previa?.yaRegistrada && (
              <button type="button" onClick={guardar} disabled={guardando} className={botonPrimario}>{guardando ? "Registrando…" : "Registrar compra"}</button>
            )}
          </div>
        </>
      }>
      <LectorFoto<Borrador> url="/api/inventario/compras/foto" inicial={foto} onLeida={leida} />
      {previa?.yaRegistrada ? (
        <p role="status" className="mt-5 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">La factura {doc.numero} de {doc.proveedor || doc.ruc} ya está registrada en inventario o como gasto.</p>
      ) : previa?.facturaSistema ? (
        <div role="status" className="mt-5 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-sm text-pos-warn">
          <p>Esta factura ya está en Documentos. Regístrala con sus datos exactos en lugar de los de la foto.</p>
          <button type="button" onClick={() => onDelSistema(previa.facturaSistema!)} className="min-h-11 cursor-pointer font-semibold underline">Abrir la factura</button>
        </div>
      ) : lineas && (
        <div className="mt-5 flex flex-col gap-5">
          <p role="status" className="text-sm text-pos-muted">Compara cada dato con tu factura. La lectura puede tener errores.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {texto("proveedor", "Proveedor", { maxLength: 255 })}
            {texto("ruc", "RUC del proveedor", { maxLength: 13, inputMode: "numeric" })}
            {texto("numero", "Número", { maxLength: 20, placeholder: "001-001-000000123" })}
            {texto("fecha", "Fecha", { type: "date", max: hoyLocal() })}
            {texto("total", "Total de la factura", { inputMode: "decimal" })}
            {texto("iva", "IVA", { inputMode: "decimal" }, "Pon 0 si es una nota de venta.")}
          </div>
          <ol className="flex flex-col gap-3">
            {lineas.map((l, i) => {
              const id = `${ids}-${l.clave}`;
              return (
                <li key={l.clave} className="rounded-2xl border border-pos-line p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2 flex items-end gap-2">
                      <Campo id={`${id}-d`} titulo={`Línea ${i + 1}`} className="flex-1">
                        <input id={`${id}-d`} value={l.descripcion} maxLength={300} onChange={(e) => editar(l.clave, { descripcion: e.target.value })} className={campoClase} />
                      </Campo>
                      {lineas.length > 1 && (
                        <button type="button" onClick={() => setLineas(lineas.filter((x) => x.clave !== l.clave))} aria-label={`Quitar la línea ${i + 1}`}
                          className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-pos-muted hover:bg-pos-bg hover:text-pos-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-brand/40"><Trash2 className="size-4" aria-hidden /></button>
                      )}
                    </div>
                    <Campo id={`${id}-c`} titulo="Cantidad en la factura">
                      <input id={`${id}-c`} value={l.cantidad} onChange={(e) => editar(l.clave, { cantidad: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
                    </Campo>
                    <Campo id={`${id}-v`} titulo="Costo total sin IVA">
                      <input id={`${id}-v`} value={l.costo} onChange={(e) => editar(l.clave, { costo: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
                    </Campo>
                    <Campo id={`${id}-p`} titulo="Producto en tu inventario" className={l.destino === OMITIR ? "col-span-2" : "col-span-2 sm:col-span-1"}>
                      <select id={`${id}-p`} value={l.destino} onChange={(e) => editar(l.clave, { destino: e.target.value })} className={cn(campoClase, "cursor-pointer")}>
                        <option value="">Elegir…</option>
                        <option value={OMITIR}>No es inventario</option>
                        {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.codigo})</option>)}
                      </select>
                    </Campo>
                    {l.destino !== OMITIR && (
                      <Campo id={`${id}-u`} titulo="Unidades que entran" className="col-span-2 sm:col-span-1">
                        <input id={`${id}-u`} value={l.unidades} onChange={(e) => editar(l.clave, { unidades: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
                      </Campo>
                    )}
                  </div>
                  {creando === l.clave ? (
                    <CrearProducto linea={{ ...l, linea: i + 1 }} categorias={categorias} onCancelar={() => setCreando(null)}
                      onCreado={(nuevo) => { setProductos((previos) => [...previos, nuevo]); editar(l.clave, { destino: nuevo.id }); setCreando(null); }} />
                  ) : !l.destino && (
                    <button type="button" onClick={() => setCreando(l.clave)} className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-pos-brand hover:underline"><Plus className="size-4" aria-hidden /> Crear producto</button>
                  )}
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={() => setLineas([...lineas, lineaVacia()])} className={cn(botonSecundario, "self-start")}><Plus className="size-4" aria-hidden /> Agregar línea</button>
          <div className={cn("rounded-2xl border p-4 text-sm", descuadre ? "border-pos-warn/40 bg-pos-warn-bg text-pos-warn" : "border-pos-line")}>
            <dl className="flex flex-wrap justify-between gap-x-6 gap-y-1 tabular-nums">
              <div className="flex gap-2"><dt>Suma de las líneas</dt><dd className="font-semibold">{usd.format(suma)}</dd></div>
              <div className="flex gap-2"><dt>Factura sin IVA</dt><dd className="font-semibold">{Number.isFinite(base) ? usd.format(base) : "—"}</dd></div>
            </dl>
            {descuadre && (
              <>
                <p className="mt-2">No coinciden. Revisa primero que no falte una línea ni haya un número mal leído.</p>
                {suma > 0 && base > 0 && <button type="button" onClick={ajustar} className="mt-1 min-h-11 cursor-pointer text-left font-semibold underline">Los precios incluyen IVA, descuento u otros cargos: repartir la diferencia</button>}
              </>
            )}
          </div>
          {conProducto > 0 && (
            <fieldset className="rounded-2xl border border-pos-line p-4">
              <legend className="px-1 text-sm font-semibold">¿Esta mercadería ya está contada en tu stock?</legend>
              {[{ valor: true, titulo: "No, sumar al stock" }, { valor: false, titulo: "Sí, solo registrar el costo" }].map((opcion) => (
                <label key={opcion.titulo} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
                  <input type="radio" name={`${ids}-stock`} checked={sumarStock === opcion.valor} onChange={() => setSumarStock(opcion.valor)} className="size-4 accent-pos-brand" /> {opcion.titulo}
                </label>
              ))}
            </fieldset>
          )}
          {conProducto > 0 && puedeCredito && <PagoCompra pago={pago} fecha={doc.fecha} onChange={(p) => { setPago(p); setError(null); }} />}
        </div>
      )}
    </Drawer>
  );
}
