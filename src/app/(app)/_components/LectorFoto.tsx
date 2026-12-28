"use client";

import { useEffect, useId, useState } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { leerFoto } from "@/lib/foto-factura";
import { cn } from "@/lib/utils";
import { mensajeDe } from "./operacion";

/** Elige una foto y entrega el borrador leído. `inicial` es la que llega desde el asistente. */
export default function LectorFoto<T>({ url, inicial, onLeida, className }: { url: string; inicial?: File | null; onLeida: (borrador: T) => void; className?: string }) {
  const id = useId();
  const [archivo, setArchivo] = useState<File | null>(inicial ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!archivo) return;
    let vigente = true;
    leerFoto<T>(archivo, url)
      .then((borrador) => { if (vigente) onLeida(borrador); })
      .catch((e: unknown) => { if (vigente) setError(mensajeDe(e, "No se pudo leer la foto")); })
      .finally(() => { if (vigente) setArchivo(null); });
    return () => { vigente = false; };
  }, [archivo, url, onLeida]);

  return (
    <div className={cn("rounded-2xl border border-pos-line bg-pos-bg p-4", className)}>
      <input id={id} type="file" accept="image/*" disabled={!!archivo} className="peer sr-only" aria-describedby={`${id}-ayuda`}
        onChange={(e) => { const elegido = e.target.files?.[0]; e.target.value = ""; if (elegido) { setError(null); setArchivo(elegido); } }} />
      <label htmlFor={id} aria-busy={!!archivo}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-pos-line-strong bg-white px-4 text-sm font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-pos-brand/40 peer-disabled:cursor-default peer-disabled:opacity-60 hover:bg-pos-panel">
        {archivo ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Camera className="size-4" aria-hidden />}
        {archivo ? "Leyendo la foto…" : "Llenar con una foto"}
      </label>
      <p id={`${id}-ayuda`} role="status" className="mt-2 text-xs text-pos-muted">
        {archivo ? "Suele tardar menos de un minuto." : "La foto se envía al proveedor de IA de tu empresa para leerla. ATI no la guarda."}
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-pos-brand">{error}</p>}
    </div>
  );
}
