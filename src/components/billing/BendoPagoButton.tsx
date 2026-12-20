"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiFetch";

const STORAGE_KEY = "exa_bendo_pago_pendiente";
const INTERVALO_MS = 5_000;
const MAX_INTENTOS = 360; // 30 min
const FINALES = new Set(["aprobado", "cancelado", "expirado", "fallido", "en_revision"]);

type Resultado = { estado: string; planCodigo: string; periodo: string; pagoId: string };

/**
 * Pago con tarjeta vía BENDO (Geopagos): crea el link, abre el checkout en otra pestaña
 * y consulta el estado hasta que Geopagos lo confirma.
 */
export default function BendoPagoButton({
  planCodigo,
  periodo,
  empresaId,
  etiqueta,
  className,
  onAprobado,
}: {
  planCodigo: string;
  periodo: "mensual" | "anual";
  empresaId?: string;
  etiqueta: string;
  className?: string;
  onAprobado?: (resultado: Resultado) => void;
}) {
  const [abriendo, setAbriendo] = useState(false);
  const [pagoId, setPagoId] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);
  const intentos = useRef(0);

  // Retoma un pago abierto antes de recargar o volver del checkout.
  useEffect(() => {
    const guardado = sessionStorage.getItem(STORAGE_KEY);
    if (guardado) setPagoId(guardado);
  }, []);

  const consultar = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/billing/bendo/status?pagoId=${encodeURIComponent(id)}`);
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.message || "No se pudo consultar el pago.");
    return json.data as Resultado;
  }, []);

  const terminar = useCallback((resultado: Resultado) => {
    sessionStorage.removeItem(STORAGE_KEY);
    setPagoId(null);
    setCheckoutUrl(null);
    if (resultado.estado === "aprobado") {
      toast.success("Pago aprobado. Tu plan quedó activo.");
      if (onAprobado) onAprobado(resultado);
      else window.location.assign(
        `/registro/gracias?status=aprobado&plan=${encodeURIComponent(resultado.planCodigo)}&periodo=${encodeURIComponent(resultado.periodo)}&pagoId=${encodeURIComponent(resultado.pagoId)}`,
      );
    } else if (resultado.estado === "en_revision") {
      toast.warning("Recibimos un pago con un monto distinto al esperado. Nuestro equipo lo revisará antes de activar el plan.");
    } else {
      toast.error(resultado.estado === "expirado" ? "El link de pago expiró. Genera uno nuevo." : "El pago no se completó.");
    }
  }, [onAprobado]);

  useEffect(() => {
    if (!pagoId) return;
    intentos.current = 0;
    let activo = true;
    const timer = window.setInterval(async () => {
      if (!activo) return;
      intentos.current += 1;
      if (intentos.current > MAX_INTENTOS) {
        window.clearInterval(timer);
        return;
      }
      try {
        const resultado = await consultar(pagoId);
        if (activo && FINALES.has(resultado.estado)) {
          window.clearInterval(timer);
          terminar(resultado);
        }
      } catch {
        /* reintenta en el siguiente ciclo */
      }
    }, INTERVALO_MS);
    return () => { activo = false; window.clearInterval(timer); };
  }, [pagoId, consultar, terminar]);

  async function pagar() {
    // Abrir la pestaña dentro del clic evita el bloqueo de ventanas emergentes.
    const ventana = window.open("", "_blank");
    setAbriendo(true);
    try {
      const res = await apiFetch("/api/billing/payphone/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCodigo, periodo, empresaId, metodo: "bendo" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "No se pudo iniciar el pago.");
      const url = new URL(json.data.paymentUrl);
      if (url.protocol !== "https:") throw new Error("No se pudo abrir el pago seguro.");
      sessionStorage.setItem(STORAGE_KEY, json.data.pagoId);
      setPagoId(json.data.pagoId);
      setCheckoutUrl(url.href);
      if (ventana) {
        ventana.opener = null;
        ventana.location.href = url.href;
      } else {
        window.location.assign(url.href);
      }
    } catch (error) {
      ventana?.close();
      toast.error(error instanceof Error ? error.message : "No se pudo iniciar el pago.");
    } finally {
      setAbriendo(false);
    }
  }

  async function verificarAhora() {
    if (!pagoId) return;
    setVerificando(true);
    try {
      const resultado = await consultar(pagoId);
      if (FINALES.has(resultado.estado)) terminar(resultado);
      else toast.info("Todavía no recibimos la confirmación del pago.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo consultar el pago.");
    } finally {
      setVerificando(false);
    }
  }

  function cancelarEspera() {
    sessionStorage.removeItem(STORAGE_KEY);
    setPagoId(null);
    setCheckoutUrl(null);
  }

  if (pagoId) {
    return (
      <div role="status" className="space-y-3 rounded-xl border border-brand-gray-200 p-4 text-sm">
        <p className="flex items-center gap-2 font-bold">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Esperando la confirmación del pago con tarjeta…
        </p>
        <p className="text-brand-gray-600">Completa el pago en la pestaña de BENDO. Tu plan se activa en cuanto se apruebe.</p>
        <div className="flex flex-wrap gap-2">
          {checkoutUrl && (
            <a href={checkoutUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-lg border border-brand-gray-900 px-4 font-bold">
              Abrir el pago de nuevo
            </a>
          )}
          <button type="button" onClick={() => void verificarAhora()} disabled={verificando}
            className="inline-flex min-h-11 items-center rounded-lg bg-brand-red px-4 font-bold text-white disabled:opacity-60">
            {verificando ? "Verificando…" : "Ya pagué, verificar"}
          </button>
          <button type="button" onClick={cancelarEspera} className="inline-flex min-h-11 items-center px-2 font-semibold text-brand-gray-600 underline">
            Usar otro método
          </button>
        </div>
      </div>
    );
  }

  return (
    <button type="button" disabled={abriendo} onClick={() => void pagar()}
      className={className ?? "flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-brand-red px-4 font-bold text-white disabled:opacity-60"}>
      <CreditCard className="size-4" aria-hidden />
      {abriendo ? "Abriendo pago seguro…" : etiqueta}
    </button>
  );
}
