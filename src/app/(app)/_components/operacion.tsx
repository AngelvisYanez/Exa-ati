"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Topbar from "@/components/layout/Topbar";
import { apiFetch } from "@/lib/apiFetch";
import { cn } from "@/lib/utils";
import { leerError } from "../inventario/_lib/inventario";
import { posFont } from "../punto-de-venta/_lib/pos-font";

export const usd = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });
export const fechaCorta = (fecha: string) => fecha.split("-").reverse().join("/");
/** Acepta coma o punto decimal. Vacío o inválido da NaN. */
export const numero = (valor: string) => (valor.trim() ? Number(valor.trim().replace(",", ".")) : NaN);
export const etiqueta = "mb-1 block text-xs font-medium";
export const hoyLocal = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date());

export async function enviar<T = unknown>(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body: unknown, porDefecto: string): Promise<T> {
  const res = await apiFetch(url, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  if (!res.ok) throw new Error(await leerError(res, porDefecto));
  return (await res.json()) as T;
}

export const mensajeDe = (error: unknown, porDefecto: string) => (error instanceof Error ? error.message : porDefecto);

/** Carga `{ data }` de una ruta y descarta las respuestas que llegan tarde. */
export function useDatos<T>(url: string, porDefecto: string) {
  const [estado, setEstado] = useState<{ url: string; datos: T | null; error: string | null } | null>(null);
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let vigente = true;
    apiFetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(await leerError(res, porDefecto));
        const { data } = (await res.json()) as { data: T };
        if (vigente) setEstado({ url, datos: data, error: null });
      })
      .catch((e: unknown) => { if (vigente) setEstado({ url, datos: null, error: mensajeDe(e, porDefecto) }); });
    return () => { vigente = false; };
  }, [url, intento, porDefecto]);
  const recargar = useCallback(() => setIntento((n) => n + 1), []);
  const actual = estado?.url === url ? estado : null;
  return { datos: actual?.datos ?? null, error: actual?.error ?? null, cargando: !actual, recargar };
}

export function Pagina({ titulo, descripcion, acciones, children }: { titulo: string; descripcion: string; acciones?: ReactNode; children: ReactNode }) {
  return (
    <>
      <title>{`${titulo} - EXA ATI`}</title>
      <Topbar title={titulo} hideTitle />
      <main className={cn(posFont.className, "flex-1 bg-pos-bg px-4 pt-6 pb-28 text-pos-ink sm:px-6 lg:px-8")}>
        <div className="mx-auto flex max-w-[1100px] flex-col gap-5">
          <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>
              <p className="mt-0.5 text-sm text-pos-muted">{descripcion}</p>
            </div>
            {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
          </header>
          {children}
        </div>
      </main>
    </>
  );
}

export function Campo({ id, titulo, ayuda, className, children }: { id: string; titulo: string; ayuda?: string; className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className={etiqueta}>{titulo}</label>
      {children}
      {ayuda && <p className="mt-1 text-xs text-pos-muted">{ayuda}</p>}
    </div>
  );
}

export function MensajeError({ children }: { children: string | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (children) ref.current?.focus(); }, [children]);
  return children && <p ref={ref} tabIndex={-1} role="alert" className="mb-3 rounded-[10px] bg-pos-brand-soft px-3 py-2 text-sm text-acento focus:outline-none">{children}</p>;
}

export function Cifra({ titulo, valor, fuerte = false }: { titulo: string; valor: string; fuerte?: boolean }) {
  return (
    <div className="rounded-2xl border border-pos-line bg-card p-4">
      <dt className="text-xs text-pos-muted">{titulo}</dt>
      <dd className={cn("mt-1 font-bold tabular-nums", fuerte ? "text-2xl" : "text-lg")}>{valor}</dd>
    </div>
  );
}
