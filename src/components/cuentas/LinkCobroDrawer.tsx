"use client";

import { useId, useState } from "react";
import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Campo, MensajeError, enviar, mensajeDe, numero, usd, useDatos } from "@/app/(app)/_components/operacion";
import Drawer from "@/app/(app)/inventario/_components/Drawer";
import { botonPrimario, botonSecundario, campoClase } from "@/app/(app)/inventario/_components/ProductoDrawer";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { cn } from "@/lib/utils";
import type { LinkCobro } from "@/services/sri-api/links-cobro";

type Pasarela = { configurada: boolean; storeId: string | null; puedeEditar: boolean };
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { timeZone: "America/Guayaquil", day: "2-digit", month: "2-digit", year: "numeric" });
const estados = { ACTIVO: "Vigente", PAGADO: "Pagado", ANULADO: "Anulado", VENCIDO: "Vencido" };

export default function LinkCobroDrawer({ cuenta, onClose, onCambio }: {
  cuenta: { id: string; documento: string; cliente: string; saldo: number }; onClose: () => void; onCambio: () => void;
}) {
  const { datos: pasarela, error, cargando, recargar } = useDatos<Pasarela>("/api/cuentas-por-cobrar/pasarela", "No se pudo abrir el link de cobro");
  const [editando, setEditando] = useState(false);

  return (
    <Drawer open onClose={onClose} titulo="Link de cobro" descripcion={`${cuenta.cliente} · ${cuenta.documento} · saldo ${usd.format(cuenta.saldo)}`}
      pie={<div className="flex justify-end"><button type="button" onClick={onClose} className={botonSecundario}>Cerrar</button></div>}>
      {cargando ? <TableSkeleton rows={3} columns={2} /> : error ? <MensajeError>{error}</MensajeError> : !pasarela!.configurada || editando ? (
        pasarela!.puedeEditar ? <ConectarPayphone pasarela={pasarela!} onCancelar={editando ? () => setEditando(false) : undefined} onLista={() => { setEditando(false); recargar(); }} />
          : <p className="text-sm text-pos-muted">Tu empresa todavía no conecta su cuenta de PayPhone. Pide a un administrador que lo haga desde esta misma pantalla.</p>
      ) : (
        <>
          <Links cuenta={cuenta} onCambio={onCambio} />
          {pasarela!.puedeEditar && (
            <p className="mt-6 border-t border-pos-line pt-4 text-xs text-pos-muted">
              El dinero entra a tu cuenta de PayPhone, tienda {pasarela!.storeId}. <button type="button" onClick={() => setEditando(true)} className="min-h-11 cursor-pointer font-semibold text-pos-brand hover:underline">Cambiar cuenta</button>
            </p>
          )}
        </>
      )}
    </Drawer>
  );
}

function Links({ cuenta, onCambio }: { cuenta: { id: string; cliente: string; documento: string; saldo: number }; onCambio: () => void }) {
  const ids = useId();
  const url = `/api/cuentas-por-cobrar/${cuenta.id}/links`;
  const { datos: links, error: errorLista, cargando, recargar } = useDatos<LinkCobro[]>(url, "No se pudieron cargar los links");
  const [monto, setMonto] = useState(cuenta.saldo > 0 ? cuenta.saldo.toFixed(2) : "");
  const [dias, setDias] = useState("7");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const vigente = links?.some((l) => l.estado === "ACTIVO");

  async function hacer(accion: () => Promise<string | null>) {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      const mensaje = await accion();
      if (mensaje) toast.success(mensaje);
      recargar();
    } catch (e) {
      setError(mensajeDe(e, "No se pudo completar la operación"));
    } finally {
      setOcupado(false);
    }
  }

  function crear() {
    if (!(numero(monto) > 0) || numero(monto) > cuenta.saldo + 0.004) return setError(`Escribe un monto entre $0,01 y ${usd.format(cuenta.saldo)}.`);
    void hacer(async () => {
      await enviar(url, "POST", { monto: numero(monto), dias: Number(dias) }, "No se pudo crear el link");
      return "Link creado";
    });
  }

  const verificar = (id: string) => hacer(async () => {
    const { data } = await enviar<{ data: { estado: string; mensaje: string } }>(`${url}/${id}`, "POST", { accion: "verificar" }, "No se pudo verificar el pago");
    if (data.estado === "PAGADO") { onCambio(); return data.mensaje; }
    toast.info(data.mensaje);
    return null;
  });

  return (
    <>
      <MensajeError>{error}</MensajeError>
      {cuenta.saldo > 0 && links && !links.some((l) => l.porVerificar) && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id={`${ids}-m`} titulo="Monto a cobrar">
              <input id={`${ids}-m`} value={monto} onChange={(e) => { setMonto(e.target.value); setError(null); }} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
            </Campo>
            <Campo id={`${ids}-d`} titulo="Vigencia">
              <select id={`${ids}-d`} value={dias} onChange={(e) => setDias(e.target.value)} className={cn(campoClase, "cursor-pointer")}>
                {[1, 3, 7, 15, 30].map((d) => <option key={d} value={d}>{d === 1 ? "1 día" : `${d} días`}</option>)}
              </select>
            </Campo>
          </div>
          <button type="button" onClick={crear} disabled={ocupado} className={cn(botonPrimario, "mt-4")}>{vigente ? "Reemplazar el link vigente" : "Crear link"}</button>
          {vigente && <p className="mt-2 text-xs text-pos-muted">El link vigente dejará de funcionar.</p>}
        </>
      )}
      <h3 className="mt-6 mb-2 first:mt-0 text-sm font-semibold">Links de esta cuenta</h3>
      {cargando ? <TableSkeleton rows={2} columns={2} /> : errorLista ? <p role="alert" className="text-sm text-pos-brand">{errorLista}</p> : !links!.length ? <p className="text-sm text-pos-muted">Todavía no hay links.</p> : (
        <ul className="divide-y divide-pos-line rounded-2xl border border-pos-line">
          {links!.map((l) => (
            <li key={l.id} className="p-4 text-sm">
              <div className="flex justify-between gap-3">
                <span className="font-semibold tabular-nums">{usd.format(l.monto)}</span>
                <span className={l.estado === "PAGADO" ? "font-semibold text-pos-ok" : "text-pos-muted"}>{estados[l.estado]}{l.estado === "ACTIVO" ? ` hasta el ${fecha(l.venceEn)}` : ""}</span>
              </div>
              {l.porVerificar && (
                <div role="status" className="mt-2 rounded-[10px] bg-pos-warn-bg px-3 py-2 text-pos-warn">
                  <p>{l.porVerificar}</p>
                  <div className="flex flex-wrap gap-x-4">
                    <button type="button" disabled={ocupado} onClick={() => verificar(l.id)} className="min-h-11 cursor-pointer font-semibold underline">Verificar en PayPhone</button>
                    <button type="button" disabled={ocupado} className="min-h-11 cursor-pointer underline"
                      onClick={() => { if (window.confirm("Descártalo solo si en tu cuenta de PayPhone no aparece el cobro, o si ya lo devolviste. ATI no registrará ningún pago.")) void hacer(async () => { await enviar(`${url}/${l.id}`, "POST", { accion: "descartar" }, "No se pudo descartar"); return "Pago descartado"; }); }}>Descartar</button>
                  </div>
                </div>
              )}
              {l.estado === "ACTIVO" && !l.porVerificar && (
                <>
                  <p className="mt-1 break-all text-xs text-pos-muted">{l.url}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className={botonSecundario} onClick={() => navigator.clipboard.writeText(l.url).then(() => toast.success("Link copiado"), () => setError("No se pudo copiar. Selecciona el link y cópialo."))}><Copy className="size-4" aria-hidden /> Copiar</button>
                    <a className={botonSecundario} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Hola. Puedes pagar ${usd.format(l.monto)} del documento ${cuenta.documento} aquí: ${l.url}`)}`}><MessageCircle className="size-4" aria-hidden /> WhatsApp</a>
                    <button type="button" disabled={ocupado} className="min-h-11 cursor-pointer px-2 text-sm font-medium text-pos-brand hover:underline" onClick={() => hacer(async () => { await enviar(`${url}/${l.id}`, "DELETE", undefined, "No se pudo anular el link"); return "Link anulado"; })}>Anular</button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ConectarPayphone({ pasarela, onLista, onCancelar }: { pasarela: Pasarela; onLista: () => void; onCancelar?: () => void }) {
  const ids = useId();
  const [storeId, setStoreId] = useState(pasarela.storeId ?? "");
  const [token, setToken] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const origen = window.location.origin;

  async function ejecutar(accion: () => Promise<unknown>, mensaje: string) {
    if (guardando) return;
    setGuardando(true);
    setError(null);
    try {
      await accion();
      toast.success(mensaje);
      onLista();
    } catch (e) {
      setError(mensajeDe(e, "No se pudo guardar la cuenta"));
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      if (!storeId.trim() || !token.trim()) return setError("Escribe el StoreId y el token.");
      void ejecutar(() => enviar("/api/cuentas-por-cobrar/pasarela", "PUT", { storeId, token }, "No se pudo guardar la cuenta"), "Cuenta de PayPhone conectada");
    }}>
      <p className="text-sm">Conecta la cuenta de PayPhone Business de tu empresa. Los pagos de tus clientes entran directo a ella.</p>
      <ol className="my-4 list-decimal space-y-1 pl-5 text-sm text-pos-muted">
        <li>En PayPhone Developer crea una aplicación de tipo WEB.</li>
        <li>Escribe este dominio: <span className="font-medium break-all text-pos-ink">{origen}</span></li>
        <li>Escribe esta URL de respuesta: <span className="font-medium break-all text-pos-ink">{origen}/api/pagos/respuesta</span></li>
        <li>Copia aquí el StoreId y el token.</li>
      </ol>
      <MensajeError>{error}</MensajeError>
      <div className="grid gap-4">
        <Campo id={`${ids}-s`} titulo="StoreId">
          <input id={`${ids}-s`} value={storeId} maxLength={100} autoComplete="off" onChange={(e) => setStoreId(e.target.value)} className={campoClase} />
        </Campo>
        <Campo id={`${ids}-t`} titulo="Token" ayuda="Se guarda cifrado y no se vuelve a mostrar. Se comprueba con el primer pago.">
          <input id={`${ids}-t`} type="password" value={token} autoComplete="new-password" onChange={(e) => setToken(e.target.value)} className={campoClase} />
        </Campo>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="submit" disabled={guardando} className={botonPrimario}>{guardando ? "Guardando…" : "Conectar cuenta"}</button>
        {onCancelar && <button type="button" onClick={onCancelar} className={botonSecundario}>Cancelar</button>}
        {pasarela.configurada && (
          <button type="button" disabled={guardando} className="min-h-11 cursor-pointer px-2 text-sm font-medium text-pos-brand hover:underline"
            onClick={() => { if (window.confirm("Los links vigentes dejarán de cobrar. ¿Desconectar la cuenta?")) void ejecutar(() => enviar("/api/cuentas-por-cobrar/pasarela", "DELETE", undefined, "No se pudo desconectar"), "Cuenta desconectada"); }}>Desconectar</button>
        )}
      </div>
    </form>
  );
}
