"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, Camera, ChevronRight, Plus, Search, ShoppingCart } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { apiFetch } from "@/lib/apiFetch";
import { CODIGO_MAX, etiquetaStock } from "@/lib/inventario/catalogo";
import { cn } from "@/lib/utils";
import type { Compra, LineaCompra } from "@/services/sri-api/compras";
import CompraFoto from "./CompraFoto";
import Drawer from "./Drawer";
import PagoCompra, { PAGO_INICIAL, cuerpoPago, errorPago, resultadoCompra, usePuedeCuentasPorPagar, type CuentaCreada } from "./PagoCompra";
import { botonPrimario, botonSecundario, campoClase } from "./ProductoDrawer";
import { leerError, productoDesdeApi, type Categoria, type Producto } from "../_lib/inventario";

const usd = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });
const usdCosto = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", maximumFractionDigits: 4 });
const fechaCorta = (fecha: string) => fecha.split("-").reverse().join("/");
const numero = (valor: string) => (valor.trim() ? Number(valor.replace(",", ".")) : NaN);
export const OMITIR = "omitir";
const etiqueta = "mb-1 block text-xs font-medium";

type Asignacion = { destino: string; unidades: string };
type Detalle = { compra: Compra; sumaStock: boolean | null; lineas: LineaCompra[] };

interface ComprasDrawerProps {
  /** Foto elegida en el asistente. */
  foto?: File | null;
  categorias: Categoria[];
  onClose: () => void;
  onRegistrada: (mensaje: string) => void;
}

export function unidadesValidas(texto: string) {
  const n = numero(texto);
  return n >= 0.01 && Math.abs(Number(n.toFixed(2)) - n) < 1e-9;
}

export default function ComprasDrawer({ foto, categorias, onClose, onRegistrada }: ComprasDrawerProps) {
  const ids = useId();
  const [termino, setTermino] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [registradas, setRegistradas] = useState(false);
  const [lista, setLista] = useState<{ consulta: string; compras: Compra[]; error: string | null } | null>(null);
  const [intento, setIntento] = useState(0);

  const [conFoto, setConFoto] = useState(!!foto);
  // Solo la primera vez: después de volver o de registrarla no se carga de nuevo.
  const [fotoInicial, setFotoInicial] = useState(foto);
  const salirDeFoto = () => { setConFoto(false); setFotoInicial(null); };
  const [clave, setClave] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [asignaciones, setAsignaciones] = useState<Record<number, Asignacion>>({});
  const [sumarStock, setSumarStock] = useState<boolean | null>(null);
  const [pago, setPago] = useState(PAGO_INICIAL);
  const puedeCredito = usePuedeCuentasPorPagar();
  const [creando, setCreando] = useState<number | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setBusqueda(termino.trim()), 250);
    return () => clearTimeout(t);
  }, [termino]);

  const consulta = new URLSearchParams({ ...(registradas ? { estado: "registradas" } : {}), ...(busqueda ? { termino: busqueda } : {}) }).toString();

  useEffect(() => {
    let vigente = true;
    apiFetch(`/api/inventario/compras?${consulta}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await leerError(res, "No se pudieron cargar las compras"));
        const { data } = (await res.json()) as { data: Compra[] };
        if (vigente) setLista({ consulta, compras: data, error: null });
      })
      .catch((e: unknown) => {
        if (vigente) setLista({ consulta, compras: [], error: e instanceof Error ? e.message : "No se pudieron cargar las compras" });
      });
    return () => { vigente = false; };
  }, [consulta, intento]);

  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    Promise.all([apiFetch(`/api/inventario/compras/${clave}`), apiFetch("/api/ecommerce/productos?activo=true")])
      .then(async ([resCompra, resProductos]) => {
        if (!resCompra.ok) throw new Error(await leerError(resCompra, "No se pudo abrir la compra"));
        if (!resProductos.ok) throw new Error(await leerError(resProductos, "No se pudieron cargar los productos"));
        const { data } = (await resCompra.json()) as { data: Detalle };
        const { data: filas } = (await resProductos.json()) as { data: Record<string, unknown>[] };
        if (!vigente) return;
        setProductos(filas.map(productoDesdeApi).filter((p) => p.tipo === "producto"));
        setAsignaciones(Object.fromEntries(data.lineas.map(({ linea, cantidad, sugerencia }) => [linea, {
          destino: sugerencia ? sugerencia.productoId ?? OMITIR : "",
          unidades: String(sugerencia?.productoId ? sugerencia.unidades : cantidad),
        }])));
        setDetalle(data);
      })
      .catch((e: unknown) => { if (vigente) setError(e instanceof Error ? e.message : "No se pudo abrir la compra"); });
    return () => { vigente = false; };
  }, [clave]);

  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);

  function abrir(claveAcceso: string | null) {
    setDetalle(null);
    setError(null);
    setSumarStock(null);
    setPago(PAGO_INICIAL);
    setCreando(null);
    setClave(claveAcceso);
  }

  const asignar = (linea: number, cambios: Partial<Asignacion>) =>
    setAsignaciones((previas) => ({ ...previas, [linea]: { ...previas[linea], ...cambios } }));

  const soloLectura = detalle?.compra.registrada ?? false;
  const conProducto = Object.values(asignaciones).filter(({ destino }) => destino && destino !== OMITIR).length;

  async function guardar() {
    if (!detalle || guardando) return;
    const sinAsignar = detalle.lineas.filter(({ linea }) => !asignaciones[linea]?.destino);
    const sinUnidades = detalle.lineas.filter(({ linea }) => {
      const a = asignaciones[linea];
      return a?.destino && a.destino !== OMITIR && !unidadesValidas(a.unidades);
    });
    if (sinAsignar.length) return setError(`Elige un producto o «No es inventario» en la línea ${sinAsignar.map(({ linea }) => linea).join(", ")}.`);
    if (sinUnidades.length) return setError(`Revisa las unidades de la línea ${sinUnidades.map(({ linea }) => linea).join(", ")}: mayores a 0 y con hasta 2 decimales.`);
    if (conProducto && sumarStock === null) return setError("Elige si la compra suma al stock o solo registra el costo.");
    const faltaPago = conProducto ? errorPago(pago, detalle.compra.fecha, puedeCredito) : null;
    if (faltaPago) return setError(faltaPago);
    setGuardando(true);
    setError(null);
    try {
      const res = await apiFetch("/api/inventario/compras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claveAcceso: detalle.compra.claveAcceso,
          sumarStock: sumarStock ?? false,
          ...cuerpoPago(pago, puedeCredito),
          lineas: detalle.lineas.map(({ linea }) => {
            const { destino, unidades } = asignaciones[linea];
            return destino === OMITIR ? { linea, productoId: null } : { linea, productoId: destino, unidades: numero(unidades) };
          }),
        }),
      });
      if (!res.ok) throw new Error(await leerError(res, "No se pudo registrar la compra"));
      const { data } = (await res.json()) as { data: { productos: number; sumaStock: boolean; cuentaPorPagar: CuentaCreada } };
      onRegistrada(resultadoCompra(data));
      abrir(null);
      setIntento((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo registrar la compra");
    } finally {
      setGuardando(false);
    }
  }

  const mensajeError = error && (
    <p ref={errorRef} tabIndex={-1} role="alert" className="mb-3 rounded-[10px] bg-pos-brand-soft px-3 py-2 text-sm text-pos-brand focus:outline-none">{error}</p>
  );

  if (conFoto) {
    return (
      <CompraFoto
        foto={fotoInicial}
        categorias={categorias}
        onClose={onClose}
        onVolver={salirDeFoto}
        onDelSistema={(claveAcceso) => { salirDeFoto(); abrir(claveAcceso); }}
        onRegistrada={(mensaje) => { onRegistrada(mensaje); salirDeFoto(); setIntento((n) => n + 1); }}
      />
    );
  }

  if (clave) {
    return (
      // La clave distinta remonta el panel y lleva el foco al cambiar de vista.
      <Drawer
        key="detalle"
        open
        onClose={onClose}
        titulo={detalle ? `Compra ${detalle.compra.numero}` : "Compra"}
        descripcion={detalle ? `${detalle.compra.proveedor} · ${fechaCorta(detalle.compra.fecha)} · ${usd.format(detalle.compra.importe)} con impuestos` : undefined}
        pie={
          <>
            {mensajeError}
            <div className="flex flex-wrap justify-between gap-2">
              <button type="button" onClick={() => abrir(null)} className={botonSecundario}><ArrowLeft className="size-4" aria-hidden /> Volver</button>
              {detalle && !soloLectura && (
                <button type="button" onClick={guardar} disabled={guardando} className={botonPrimario}>{guardando ? "Registrando…" : "Registrar compra"}</button>
              )}
            </div>
          </>
        }
      >
        {!detalle ? (error ? null : <TableSkeleton rows={4} columns={3} />) : soloLectura ? (
          <>
            <p className="mb-4 text-sm text-pos-muted">Esta compra ya está registrada. {detalle.sumaStock ? "Se sumó al stock." : "Solo registró el costo o se marcó fuera de inventario."}</p>
            <ul className="divide-y divide-pos-line rounded-2xl border border-pos-line">
              {detalle.lineas.map((l) => (
                <li key={l.linea} className="flex justify-between gap-3 p-3 text-sm">
                  <span className="min-w-0 break-words">{l.cantidad} × {l.descripcion}</span>
                  <span className="shrink-0 tabular-nums">{usd.format(l.costoTotal)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-pos-muted">Indica a qué producto corresponde cada línea y cuántas unidades tuyas entran. Una caja de 24 puede entrar como 24 unidades.</p>
            <ol className="flex flex-col gap-3">
              {detalle.lineas.map((l) => {
                const a = asignaciones[l.linea];
                const producto = productos.find((p) => p.id === a.destino);
                return (
                  <li key={l.linea} className="rounded-2xl border border-pos-line p-4">
                    <div className="flex justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold break-words">{l.linea}. {l.descripcion}</p>
                        <p className="text-xs text-pos-muted">{l.codigo ? `Código ${l.codigo} · ` : ""}{l.cantidad} en la factura</p>
                      </div>
                      <p className="shrink-0 font-semibold tabular-nums">{usd.format(l.costoTotal)}</p>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                      <div className="min-w-0">
                        <label htmlFor={`${ids}-p${l.linea}`} className={etiqueta}>Producto en tu inventario</label>
                        <select id={`${ids}-p${l.linea}`} value={a.destino} onChange={(e) => asignar(l.linea, { destino: e.target.value })} className={cn(campoClase, "cursor-pointer")}>
                          <option value="">Elegir…</option>
                          <option value={OMITIR}>No es inventario</option>
                          {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.codigo})</option>)}
                        </select>
                      </div>
                      {a.destino !== OMITIR && (
                        <div>
                          <label htmlFor={`${ids}-u${l.linea}`} className={etiqueta}>Unidades</label>
                          <input id={`${ids}-u${l.linea}`} value={a.unidades} onChange={(e) => asignar(l.linea, { unidades: e.target.value })} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
                        </div>
                      )}
                    </div>
                    {producto && unidadesValidas(a.unidades) && (
                      <p className="mt-2 text-xs text-pos-muted tabular-nums">
                        Costo por {producto.unidad.toLowerCase()}: {usdCosto.format(l.costoTotal / numero(a.unidades))} sin IVA. Stock actual: {etiquetaStock(producto.stock, producto.unidad)}
                      </p>
                    )}
                    {l.sugerencia && a.destino === (l.sugerencia.productoId ?? OMITIR) && (
                      <p className="mt-1 text-xs text-pos-muted">{l.sugerencia.origen === "historial" ? "Sugerido por tu compra anterior a este proveedor." : "Sugerido por código de barras."}</p>
                    )}
                    {creando === l.linea ? (
                      <CrearProducto
                        linea={l}
                        categorias={categorias}
                        onCancelar={() => setCreando(null)}
                        onCreado={(nuevo) => {
                          setProductos((previos) => [...previos, nuevo]);
                          asignar(l.linea, { destino: nuevo.id });
                          setCreando(null);
                        }}
                      />
                    ) : !a.destino && (
                      <button type="button" onClick={() => setCreando(l.linea)} className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-pos-brand hover:underline">
                        <Plus className="size-4" aria-hidden /> Crear producto
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
            {conProducto > 0 && (
              <fieldset className="rounded-2xl border border-pos-line p-4">
                <legend className="px-1 text-sm font-semibold">¿Esta mercadería ya está contada en tu stock?</legend>
                {[
                  { valor: true, titulo: "No, sumar al stock", detalle: "Registra la entrada en el kardex y actualiza el costo." },
                  { valor: false, titulo: "Sí, solo registrar el costo", detalle: "El stock no cambia." },
                ].map((opcion) => (
                  <label key={opcion.titulo} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-sm">
                    <input type="radio" name={`${ids}-stock`} checked={sumarStock === opcion.valor} onChange={() => setSumarStock(opcion.valor)} className="mt-0.5 size-4 accent-pos-brand" />
                    <span><span className="block font-medium">{opcion.titulo}</span><span className="text-pos-muted">{opcion.detalle}</span></span>
                  </label>
                ))}
              </fieldset>
            )}
            {conProducto > 0 && puedeCredito && <PagoCompra pago={pago} fecha={detalle.compra.fecha} onChange={(p) => { setPago(p); setError(null); }} />}
          </div>
        )}
      </Drawer>
    );
  }

  const cargando = lista === null || lista.consulta !== consulta;
  return (
    <Drawer
      key="lista"
      open
      onClose={onClose}
      titulo="Registrar compra"
      descripcion="Facturas de proveedores de los últimos 90 días"
      cabecera={
        <div className="flex flex-col gap-3 border-b border-pos-line px-6 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-pos-muted" aria-hidden />
            <input type="search" value={termino} onChange={(e) => setTermino(e.target.value)} aria-label="Buscar por proveedor o clave de acceso" placeholder="Proveedor o clave de acceso" className={cn(campoClase, "pl-9")} />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-pos-muted">
            <input type="checkbox" checked={registradas} onChange={(e) => setRegistradas(e.target.checked)} className="size-4 accent-pos-brand" /> Ver las ya registradas
          </label>
        </div>
      }
      pie={
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-pos-muted">¿Falta una factura? Importa su XML desde Documentos. Si no lo tienes, usa una foto.</p>
          <button type="button" onClick={() => setConFoto(true)} className={cn(botonSecundario, "shrink-0")}><Camera className="size-4" aria-hidden /> Usar una foto</button>
        </div>
      }
    >
      {cargando ? <TableSkeleton rows={5} columns={3} /> : lista.error ? (
        <EmptyState icon={<ShoppingCart className="size-5" />} title="No se pudieron cargar las compras" description={lista.error}
          action={<button type="button" onClick={() => setIntento((n) => n + 1)} className={botonSecundario}>Reintentar</button>} />
      ) : lista.compras.length === 0 ? (
        <EmptyState icon={<ShoppingCart className="size-5" />} title={busqueda ? "Ninguna compra coincide con la búsqueda" : registradas ? "Todavía no has registrado compras" : "No hay compras por registrar"} />
      ) : (
        <ul className="divide-y divide-pos-line rounded-2xl border border-pos-line">
          {lista.compras.map((c) => (
            <li key={c.claveAcceso}>
              <button type="button" onClick={() => abrir(c.claveAcceso)} className="flex w-full cursor-pointer items-center gap-3 p-4 text-left transition-colors hover:bg-pos-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pos-brand/40">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.proveedor}</span>
                  <span className="block text-xs text-pos-muted tabular-nums">{fechaCorta(c.fecha)} · {c.numero}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{usd.format(c.importe)}</span>
                <ChevronRight className="size-4 shrink-0 text-pos-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

/** `linea` puede venir de un XML o de una foto. */
export function CrearProducto({ linea, categorias, onCancelar, onCreado }: { linea: Pick<LineaCompra, "linea" | "codigo" | "descripcion" | "ivaPorcentaje">; categorias: Categoria[]; onCancelar: () => void; onCreado: (producto: Producto) => void }) {
  const ids = useId();
  const [nombre, setNombre] = useState(linea.descripcion);
  const [codigo, setCodigo] = useState(linea.codigo.slice(0, CODIGO_MAX));
  const [categoriaId, setCategoriaId] = useState("");
  const [precio, setPrecio] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const iva = [15, 5, 0].includes(linea.ivaPorcentaje) ? linea.ivaPorcentaje : 15;

  async function crear() {
    if (guardando) return;
    if (!nombre.trim() || !codigo.trim() || !categoriaId || !(numero(precio) > 0)) return setError("Completa el nombre, el código, la categoría y un precio mayor a 0.");
    setGuardando(true);
    setError(null);
    const cuerpo = { codigo: codigo.trim(), nombre: nombre.trim(), categoriaId, precioUnitario: numero(precio), ivaPorcentaje: iva, tipo: "producto", stock: 0 };
    try {
      const res = await apiFetch("/api/ecommerce/productos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });
      if (!res.ok) throw new Error(await leerError(res, "No se pudo crear el producto"));
      const { id } = (await res.json()) as { id: string };
      onCreado(productoDesdeApi({ id, codigo: cuerpo.codigo, nombre: cuerpo.nombre, precio_unitario: cuerpo.precioUnitario, iva_porcentaje: iva, stock: 0, activo: true, categoria_id: categoriaId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo crear el producto");
      setGuardando(false);
    }
  }

  return (
    <div role="group" aria-label={`Producto nuevo para la línea ${linea.linea}`} className="mt-3 grid gap-3 rounded-[10px] bg-pos-bg p-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor={`${ids}-n`} className={etiqueta}>Nombre</label>
        <input id={`${ids}-n`} autoFocus value={nombre} maxLength={300} onChange={(e) => setNombre(e.target.value)} className={campoClase} />
      </div>
      <div>
        <label htmlFor={`${ids}-c`} className={etiqueta}>Código</label>
        <input id={`${ids}-c`} value={codigo} maxLength={CODIGO_MAX} onChange={(e) => setCodigo(e.target.value)} className={campoClase} />
      </div>
      <div>
        <label htmlFor={`${ids}-v`} className={etiqueta}>Precio de venta sin IVA</label>
        <input id={`${ids}-v`} value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${ids}-k`} className={etiqueta}>Categoría</label>
        <select id={`${ids}-k`} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} className={cn(campoClase, "cursor-pointer")}>
          <option value="">{categorias.length ? "Elegir…" : "Crea primero una categoría en Inventario"}</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="text-sm text-pos-brand sm:col-span-2">{error}</p>}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" onClick={onCancelar} className={botonSecundario}>Cancelar</button>
        <button type="button" onClick={crear} disabled={guardando} className={botonPrimario}>{guardando ? "Creando…" : "Crear producto"}</button>
      </div>
    </div>
  );
}
