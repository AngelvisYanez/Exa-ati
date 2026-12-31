"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import DateRangeFilter, { formatDateRangeLabel, type DateRange } from "@/components/DateRangeFilter";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Vista unificada: flujo (emitidos/recibidos) + retenciones en un solo control. */
export type DocumentosViewFilter = "todos" | "emitidos" | "recibidos" | "retenciones";
export type DocumentosEstadoFilter = "todos" | "autorizados" | "espera" | "no-autorizados";

const VISTAS: { value: DocumentosViewFilter; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "emitidos", label: "Emitidos" },
  { value: "recibidos", label: "Recibidos" },
  { value: "retenciones", label: "Retenciones" },
];

const ESTADOS: { value: DocumentosEstadoFilter; label: string }[] = [
  { value: "todos", label: "Estado: todos" },
  { value: "autorizados", label: "Autorizados" },
  { value: "espera", label: "En proceso" },
  { value: "no-autorizados", label: "No autorizados" },
];

const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento";

/** Botón con el período elegido; al abrirlo muestra meses, presets y rango libre. */
export function PeriodoSelector({ value, onChange }: { value: DateRange; onChange: (value: DateRange) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = formatDateRangeLabel(value).replace(/^(\p{L}+) de (\d{4})$/u, "$1 $2");

  useEffect(() => {
    if (!open) return;
    const fuera = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [open]);

  return (
    <div ref={root} className="sm:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`Período: ${label}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-brand-gray-200 bg-card px-4 text-sm font-semibold text-brand-gray-900 hover:bg-brand-gray-50 ${foco}`}
      >
        <CalendarDays aria-hidden className="size-[17px]" strokeWidth={1.8} />
        <span className="first-letter:uppercase">{label}</span>
        <ChevronDown aria-hidden className={`size-4 text-brand-gray-600 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="group" aria-label="Elegir período" className="absolute inset-x-3 z-30 mt-1.5 rounded-xl border border-brand-gray-200 bg-popover p-4 shadow-lg sm:inset-x-auto sm:right-0 sm:w-[min(40rem,calc(100vw-2rem))]">
          <DateRangeFilter value={value} onChange={onChange} />
          <div className="mt-3 flex justify-end">
            <Button type="button" className="min-h-10 px-4" onClick={() => { setOpen(false); button.current?.focus(); }}>Listo</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DocumentosFilters({
  search,
  onSearchChange,
  viewFilter,
  onViewFilterChange,
  estado,
  onEstadoChange,
  children,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  viewFilter: DocumentosViewFilter;
  onViewFilterChange: (value: DocumentosViewFilter) => void;
  estado: DocumentosEstadoFilter;
  onEstadoChange: (value: DocumentosEstadoFilter) => void;
  /** Acciones sobre el listado: exportar, importar, vista. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-0 flex-1 basis-full sm:basis-64 xl:max-w-[420px]">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[17px] -translate-y-1/2 text-brand-gray-600" strokeWidth={1.8} />
        <input
          className={`h-11 w-full min-w-0 rounded-lg border border-brand-gray-200 bg-card pr-3 pl-10 text-base text-brand-gray-900 placeholder:text-brand-gray-600 sm:text-sm ${foco}`}
          placeholder="Buscar por nombre, RUC o número"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Buscar comprobantes por nombre, RUC o número"
          type="search"
        />
      </div>

      <div role="group" aria-label="Tipo de movimiento" className="grid w-full grid-cols-4 gap-1 rounded-lg bg-segmento p-1 sm:inline-flex sm:w-auto">
        {VISTAS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={viewFilter === value}
            onClick={() => onViewFilterChange(value)}
            className={cn(
              "min-h-9 cursor-pointer rounded-md px-1 text-[13px] font-semibold whitespace-nowrap transition-colors max-sm:text-xs sm:px-3.5",
              foco,
              viewFilter === value ? "bg-segmento-on text-acento" : "text-brand-gray-600 hover:text-brand-gray-900"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 xl:ml-auto">
        <div className="relative">
          <SlidersHorizontal aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[17px] -translate-y-1/2" strokeWidth={1.8} />
          <select
            aria-label="Filtrar por estado"
            value={estado}
            onChange={(e) => onEstadoChange(e.target.value as DocumentosEstadoFilter)}
            className={cn(
              "min-h-11 cursor-pointer appearance-none rounded-lg border bg-card pr-9 pl-10 text-base font-semibold text-brand-gray-900 hover:bg-brand-gray-50 sm:text-sm",
              foco,
              estado === "todos" ? "border-brand-gray-200" : "border-acento"
            )}
          >
            {ESTADOS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-brand-gray-600" />
        </div>
        {children}
      </div>
    </div>
  );
}
