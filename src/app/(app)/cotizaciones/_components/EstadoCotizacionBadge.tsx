import { cn } from "@/lib/utils";
import type { EstadoCotizacion } from "@/services/sri-api/cotizaciones";

const ESTADOS: Record<EstadoCotizacion, [string, string]> = {
  ABIERTA: ["Sin respuesta", "bg-pos-panel text-pos-ink"],
  ACEPTADA: ["Aceptada", "bg-pos-ok-bg text-pos-ok"],
  FACTURADA: ["Facturada", "bg-pos-ok-bg text-pos-ok"],
  VENCIDA: ["Vencida", "bg-pos-warn-bg text-pos-warn"],
  RECHAZADA: ["Rechazada", "bg-pos-brand-soft text-pos-brand"],
};

export default function EstadoCotizacionBadge({ estado }: { estado: EstadoCotizacion }) {
  const [texto, clase] = ESTADOS[estado];
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold", clase)}>{texto}</span>;
}
