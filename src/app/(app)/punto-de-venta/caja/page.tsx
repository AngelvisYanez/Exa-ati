"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Banknote } from "lucide-react";
import { toast } from "sonner";
import Dialog from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { cn } from "@/lib/utils";
import type { TurnoAbierto, TurnoCerrado } from "@/services/sri-api/caja";
import { Campo, Cifra, MensajeError, Pagina, enviar, mensajeDe, numero, usd, useDatos } from "../../_components/operacion";
import { botonPrimario, botonSecundario, campoClase } from "../../inventario/_components/ProductoDrawer";

const hora = new Intl.DateTimeFormat("es-EC", { dateStyle: "short", timeStyle: "short", timeZone: "America/Guayaquil" });
const NOMBRES = { VENTA: "Venta", INGRESO: "Ingreso", RETIRO: "Retiro", GASTO: "Gasto" } as const;
type Accion = "INGRESO" | "RETIRO" | "CERRAR";

function diferenciaTexto(diferencia: number) {
  return diferencia === 0 ? "Cuadra" : diferencia > 0 ? `Sobran ${usd.format(diferencia)}` : `Faltan ${usd.format(-diferencia)}`;
}

export default function CajaPage() {
  const { datos, error, cargando, recargar } = useDatos<{ turno: TurnoAbierto | null; historial: TurnoCerrado[] }>("/api/caja", "No se pudo cargar la caja");
  const [accion, setAccion] = useState<Accion | null>(null);
  const turno = datos?.turno;

  return (
    <Pagina
      titulo="Caja"
      descripcion="Controla el efectivo de tu turno en el punto de venta"
      acciones={
        <>
          <Link href="/punto-de-venta" className={botonSecundario}>Ir a vender</Link>
          {turno && <button type="button" onClick={() => setAccion("CERRAR")} className={botonPrimario}>Cerrar caja</button>}
        </>
      }
    >
      {cargando ? <TableSkeleton rows={4} columns={3} /> : error ? (
        <EmptyState icon={<AlertTriangle className="size-5" />} title="No se pudo cargar la caja" description={error}
          action={<button type="button" onClick={recargar} className={botonSecundario}>Reintentar</button>} />
      ) : (
        <>
          {turno ? <Turno turno={turno} onAccion={setAccion} /> : <AbrirCaja onAbierta={recargar} />}
          <Historial turnos={datos!.historial} />
        </>
      )}
      {turno && accion && (
        <AccionDialog key={accion} accion={accion} esperado={turno.esperado} onClose={() => setAccion(null)}
          onHecho={(mensaje) => { toast.success(mensaje); setAccion(null); recargar(); }} />
      )}
    </Pagina>
  );
}

function AbrirCaja({ onAbierta }: { onAbierta: () => void }) {
  const id = useId();
  const [monto, setMonto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function abrir(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (!(numero(monto) >= 0)) return setError("Escribe con cuánto efectivo empiezas. Puede ser 0.");
    setGuardando(true);
    setError(null);
    try {
      await enviar("/api/caja", "POST", { montoInicial: numero(monto) }, "No se pudo abrir la caja");
      toast.success("Caja abierta");
      onAbierta();
    } catch (err) {
      setError(mensajeDe(err, "No se pudo abrir la caja"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={abrir} noValidate className="rounded-2xl border border-pos-line bg-white p-5">
      <h2 className="text-lg font-bold">Abrir caja</h2>
      <p className="mt-1 mb-4 max-w-prose text-sm text-pos-muted">Mientras esté abierta, las ventas que hagas en el punto de venta se suman a tu turno. Sin caja abierta puedes vender igual, pero no se suman.</p>
      <MensajeError>{error}</MensajeError>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Campo id={id} titulo="Efectivo inicial" className="sm:w-56">
          <input id={id} value={monto} onChange={(e) => { setMonto(e.target.value); setError(null); }} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
        </Campo>
        <button type="submit" disabled={guardando} className={botonPrimario}>{guardando ? "Abriendo…" : "Abrir caja"}</button>
      </div>
    </form>
  );
}

function Turno({ turno, onAccion }: { turno: TurnoAbierto; onAccion: (accion: Accion) => void }) {
  return (
    <section aria-labelledby="turno-titulo" className="flex flex-col gap-4">
      <h2 id="turno-titulo" className="text-sm text-pos-muted">Turno abierto desde {hora.format(new Date(turno.abiertaEn))}</h2>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="col-span-2 lg:col-span-4"><Cifra titulo="Efectivo que debería haber" valor={usd.format(turno.esperado)} fuerte /></div>
        <Cifra titulo="Efectivo inicial" valor={usd.format(turno.montoInicial)} />
        <Cifra titulo="Ventas en efectivo" valor={usd.format(turno.ventasEfectivo)} />
        <Cifra titulo="Ingresos" valor={usd.format(turno.ingresos)} />
        <Cifra titulo="Retiros y gastos" valor={usd.format(turno.retiros + turno.gastos)} />
      </dl>
      {turno.otrosCobros > 0 && <p className="text-sm text-pos-muted">Además cobraste {usd.format(turno.otrosCobros)} con tarjeta o transferencia. No está en el efectivo.</p>}
      {turno.rechazadas > 0 && <p role="status" className="rounded-2xl border border-pos-warn/30 bg-pos-warn-bg px-4 py-3 text-sm text-pos-warn">Hay {usd.format(turno.rechazadas)} en ventas que el SRI no autorizó. No se suman al efectivo: revisa esas facturas.</p>}

      <div className="rounded-2xl border border-pos-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-pos-line px-4 py-3">
          <h3 className="font-semibold">Movimientos</h3>
          <div className="flex gap-2">
            <button type="button" onClick={() => onAccion("INGRESO")} className={botonSecundario}>Registrar ingreso</button>
            <button type="button" onClick={() => onAccion("RETIRO")} className={botonSecundario}>Registrar retiro</button>
          </div>
        </div>
        {turno.movimientos.length === 0 ? <EmptyState icon={<Banknote className="size-5" />} title="Todavía no hay movimientos en este turno" /> : (
          <ul className="max-h-[28rem] divide-y divide-pos-line overflow-y-auto">
            {turno.movimientos.map((m) => {
              const sale = m.tipo === "RETIRO" || m.tipo === "GASTO";
              return (
                <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium break-words">{m.tipo === "VENTA" ? "Venta" : `${NOMBRES[m.tipo]}: ${m.motivo}`}</span>
                    <span className="block text-xs text-pos-muted">{hora.format(new Date(m.creadoEn))}{m.formaPago !== "01" ? " · No es efectivo" : ""}{m.rechazada ? " · No autorizada por el SRI" : ""}</span>
                  </span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", m.rechazada && "text-pos-muted line-through")}>{sale ? "−" : ""}{usd.format(m.monto)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function AccionDialog({ accion, esperado, onClose, onHecho }: { accion: Accion; esperado: number; onClose: () => void; onHecho: (mensaje: string) => void }) {
  const ids = useId();
  const montoRef = useRef<HTMLInputElement>(null);
  const cierre = accion === "CERRAR";
  const [monto, setMonto] = useState("");
  const [texto, setTexto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valor = numero(monto);
  const boton = cierre ? "Cerrar caja" : accion === "INGRESO" ? "Registrar ingreso" : "Registrar retiro";

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (guardando) return;
    if (cierre ? !(valor >= 0) : !(valor > 0)) return setError(cierre ? "Escribe cuánto efectivo contaste. Puede ser 0." : "Escribe un monto mayor a 0.");
    if (!cierre && !texto.trim()) return setError("Escribe el motivo del movimiento.");
    setGuardando(true);
    setError(null);
    try {
      if (cierre) {
        const { data } = await enviar<{ data: { diferencia: number } }>("/api/caja/cerrar", "POST", { contado: valor, nota: texto }, "No se pudo cerrar la caja");
        onHecho(`Caja cerrada. ${diferenciaTexto(data.diferencia)}`);
      } else {
        await enviar("/api/caja/movimientos", "POST", { tipo: accion, monto: valor, motivo: texto }, "No se pudo registrar el movimiento");
        onHecho(accion === "INGRESO" ? "Ingreso registrado" : "Retiro registrado");
      }
    } catch (err) {
      setError(mensajeDe(err, "No se pudo guardar"));
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={boton} size="sm" initialFocusRef={montoRef}>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        <div>
          <MensajeError>{error}</MensajeError>
          <Campo id={`${ids}-m`} titulo={cierre ? "Efectivo contado" : "Monto"}>
            <input ref={montoRef} id={`${ids}-m`} value={monto} onChange={(e) => { setMonto(e.target.value); setError(null); }} inputMode="decimal" className={cn(campoClase, "tabular-nums")} />
          </Campo>
          {cierre && <p aria-live="polite" className="mt-2 text-sm text-pos-muted">Debería haber {usd.format(esperado)}.{valor >= 0 ? ` ${diferenciaTexto(Number((valor - esperado).toFixed(2)))}.` : ""}</p>}
        </div>
        <Campo id={`${ids}-t`} titulo={cierre ? "Nota (opcional)" : "Motivo"} ayuda={accion === "RETIRO" ? "Si pagaste un gasto del negocio, regístralo en Gastos para que cuente en tu ganancia." : undefined}>
          <input id={`${ids}-t`} value={texto} maxLength={cierre ? 300 : 255} onChange={(e) => { setTexto(e.target.value); setError(null); }} className={campoClase} />
        </Campo>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={botonSecundario}>Cancelar</button>
          <button type="submit" disabled={guardando} className={botonPrimario}>{guardando ? "Guardando…" : boton}</button>
        </div>
      </form>
    </Dialog>
  );
}

function Historial({ turnos }: { turnos: TurnoCerrado[] }) {
  if (!turnos.length) return null;
  return (
    <section aria-labelledby="historial-titulo">
      <h2 id="historial-titulo" className="mb-2 font-semibold">Últimos cierres</h2>
      <ul className="divide-y divide-pos-line rounded-2xl border border-pos-line bg-white">
        {turnos.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="min-w-0">
              <span className="block font-medium break-words">{hora.format(new Date(t.cerradaEn))}</span>
              <span className="block text-xs break-words text-pos-muted">{t.usuario}{t.nota ? ` · ${t.nota}` : ""}</span>
            </span>
            <span className="text-right tabular-nums">
              <span className={cn("block font-semibold", t.diferencia !== 0 && "text-pos-brand")}>{diferenciaTexto(t.diferencia)}</span>
              <span className="block text-xs text-pos-muted">Contado {usd.format(t.contado)} de {usd.format(t.esperado)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
