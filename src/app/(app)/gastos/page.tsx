"use client";

import { useId, useState } from "react";
import { AlertTriangle, Plus, Wallet } from "lucide-react";
import { toast } from "sonner";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { dejarFoto, useFotoPendiente } from "@/lib/foto-factura";
import { nombreCategoria, nombrePago } from "@/lib/gastos";
import type { Gasto, ResumenGastos } from "@/services/sri-api/gastos";
import { Campo, Cifra, Pagina, enviar, fechaCorta, hoyLocal, mensajeDe, usd, useDatos } from "../_components/operacion";
import { botonPrimario, botonSecundario, campoClase } from "../inventario/_components/ProductoDrawer";
import GastoDrawer from "./_components/GastoDrawer";

export default function GastosPage() {
  const id = useId();
  const [mes, setMes] = useState(() => hoyLocal().slice(0, 7));
  const { datos, error, cargando, recargar } = useDatos<{ gastos: Gasto[]; resumen: ResumenGastos }>(`/api/gastos?mes=${mes}`, "No se pudieron cargar los gastos");
  const [nuevo, setNuevo] = useState(false);
  const foto = useFotoPendiente("gasto");
  const cerrar = () => { setNuevo(false); if (foto) dejarFoto(null); };
  const [anular, setAnular] = useState<Gasto | null>(null);
  const [anulando, setAnulando] = useState(false);

  async function confirmarAnular() {
    if (!anular) return;
    setAnulando(true);
    try {
      await enviar(`/api/gastos/${anular.id}`, "DELETE", undefined, "No se pudo anular el gasto");
      toast.success("Gasto anulado");
      recargar();
    } catch (e) {
      toast.error(mensajeDe(e, "No se pudo anular el gasto"));
    } finally {
      setAnulando(false);
      setAnular(null);
    }
  }

  return (
    <Pagina titulo="Gastos" descripcion="Arriendo, servicios, sueldos y todo lo que no es mercadería para vender"
      acciones={<button type="button" onClick={() => setNuevo(true)} className={botonPrimario}><Plus className="size-4" aria-hidden /> Registrar gasto</button>}>
      <Campo id={id} titulo="Mes" className="w-full sm:w-52">
        <input id={id} type="month" value={mes} max={hoyLocal().slice(0, 7)} onChange={(e) => { if (e.target.value) setMes(e.target.value); }} className={campoClase} />
      </Campo>
      {cargando ? <TableSkeleton rows={5} columns={3} /> : error ? (
        <EmptyState icon={<AlertTriangle className="size-5" />} title="No se pudieron cargar los gastos" description={error}
          action={<button type="button" onClick={recargar} className={botonSecundario}>Reintentar</button>} />
      ) : !datos!.resumen.cantidad ? (
        <div className="rounded-2xl border border-pos-line bg-white">
          <EmptyState icon={<Wallet className="size-5" />} title="No hay gastos registrados en este mes" description="Al registrarlos, el asistente puede calcular tu ganancia neta."
            action={<button type="button" onClick={() => setNuevo(true)} className={botonSecundario}>Registrar gasto</button>} />
        </div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="col-span-2"><Cifra titulo="Total gastado con IVA" valor={usd.format(datos!.resumen.total)} fuerte /></div>
            <Cifra titulo="Sin IVA" valor={usd.format(datos!.resumen.base)} />
            <Cifra titulo="IVA" valor={usd.format(datos!.resumen.iva)} />
          </dl>
          <section aria-labelledby={`${id}-cat`} className="rounded-2xl border border-pos-line bg-white p-4">
            <h2 id={`${id}-cat`} className="mb-2 font-semibold">Por categoría, sin IVA</h2>
            <ul className="grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
              {datos!.resumen.categorias.map((c) => (
                <li key={c.categoria} className="flex justify-between gap-3 py-1"><span className="min-w-0 break-words">{nombreCategoria(c.categoria)}</span><span className="shrink-0 font-medium tabular-nums">{usd.format(c.base)}</span></li>
              ))}
            </ul>
          </section>
          <ul className="divide-y divide-pos-line rounded-2xl border border-pos-line bg-white">
            {datos!.gastos.map((g) => (
              <li key={g.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold break-words">{g.descripcion}</span>
                  <span className="block text-xs break-words text-pos-muted">{[fechaCorta(g.fecha), nombreCategoria(g.categoria), g.proveedor, g.documento, nombrePago(g.pagadoCon)].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{usd.format(g.total)}</span>
                <button type="button" onClick={() => setAnular(g)} aria-label={`Anular ${g.descripcion}`} className="min-h-11 shrink-0 cursor-pointer rounded-[10px] px-2 text-sm font-medium text-pos-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-brand/40">Anular</button>
              </li>
            ))}
          </ul>
          {datos!.gastos.length < datos!.resumen.cantidad && <p className="text-sm text-pos-muted">Se muestran los {datos!.gastos.length} más recientes de {datos!.resumen.cantidad}. Los totales incluyen todos.</p>}
        </>
      )}
      {(nuevo || foto) && <GastoDrawer foto={foto} onClose={cerrar} onGuardado={(mensaje) => { toast.success(mensaje); cerrar(); recargar(); }} />}
      <ConfirmDialog open={!!anular} title="Anular gasto" variant="danger" confirmLabel="Anular gasto" loading={anulando} onConfirm={confirmarAnular} onCancel={() => setAnular(null)}
        message={anular ? `«${anular.descripcion}» por ${usd.format(anular.total)} dejará de sumar en tus gastos.${anular.pagadoCon === "CAJA" ? " El efectivo volverá a tu caja si sigue abierta." : ""}${anular.conFactura ? " La factura quedará disponible para registrarla de nuevo." : ""}` : ""} />
    </Pagina>
  );
}
