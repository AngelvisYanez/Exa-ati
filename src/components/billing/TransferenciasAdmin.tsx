"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiFetch";
import { precioUsd } from "@/lib/plan-unico";
import { Button } from "@/components/ui/button";

const endpoint = "/api/admin/metodos-pago/transferencias";
type Fila = { id: string; nombre: string; referencia: string; importe: number; adicional: boolean; periodo: string; fecha: string };

export default function TransferenciasAdmin() {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [revision, setRevision] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function cargar() {
      try {
        const response = await apiFetch(endpoint);
        if (!response.ok) throw new Error();
        const resultado = await response.json();
        if (active) setFilas(resultado.data);
      } catch {
        if (active) toast.error("No se pudieron cargar las transferencias.");
      } finally {
        if (active) setCargando(false);
      }
    }
    void cargar();
    return () => { active = false; };
  }, []);

  async function revisar(event: FormEvent<HTMLFormElement>, fila: Fila) {
    event.preventDefault();
    const accion = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const aprobar = accion?.value !== "rechazar";
    const importe = new FormData(event.currentTarget).get("importe");
    setRevision(fila.id);
    try {
      const response = await apiFetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: fila.id, aprobar, importe: importe ? Math.round(Number(importe) * 100) : undefined }),
      });
      const resultado = await response.json();
      if (!response.ok) throw new Error(resultado.message);
      setFilas((lista) => lista.filter(({ id }) => id !== fila.id));
      toast.success(aprobar ? "Transferencia aprobada." : "Transferencia rechazada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo revisar la transferencia.");
    } finally {
      setRevision(null);
    }
  }

  return (
    <section className="space-y-3" aria-labelledby="transferencias-pendientes">
      <h2 id="transferencias-pendientes" className="font-bold">Transferencias pendientes de verificación</h2>
      {cargando ? <p role="status" className="text-sm">Cargando transferencias…</p>
        : !filas.length && <p className="text-sm text-brand-gray-600">Sin transferencias pendientes.</p>}
      {filas.map((fila) => (
        <form key={fila.id} onSubmit={(event) => void revisar(event, fila)} className="space-y-3 rounded-lg border bg-white p-4">
          <p className="text-sm font-bold">{fila.nombre} · {fila.adicional ? "RUC adicional" : fila.periodo} · {precioUsd(fila.importe)}</p>
          <p className="break-words text-sm">{fila.referencia} · {new Date(fila.fecha).toLocaleString("es-EC", { timeZone: "America/Guayaquil" })}</p>
          <label className="block text-sm font-semibold">
            Importe recibido en USD
            <input name="importe" type="number" min="0.01" step="0.01" required className="mt-1 block min-h-11 max-w-full rounded-md border px-2" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" value="aprobar" disabled={revision !== null}>Aprobar transferencia</Button>
            <Button type="submit" value="rechazar" formNoValidate variant="outline" disabled={revision !== null}>Rechazar</Button>
          </div>
        </form>
      ))}
    </section>
  );
}
