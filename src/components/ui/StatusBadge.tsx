import { CircleCheck, CircleX, Clock3, Info, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

type Tono = { className: string; icon: LucideIcon }

const OK: Tono = { className: "bg-success-pale text-exito", icon: CircleCheck }
const ESPERA: Tono = { className: "bg-aviso-pale text-aviso", icon: Clock3 }
const RECHAZO: Tono = { className: "bg-error-pale text-acento", icon: CircleX }
const NEUTRO: Tono = { className: "bg-brand-gray-100 text-brand-gray-700", icon: Info }

const ESTADOS: Record<string, { label: string; tono: Tono }> = {
  AUTORIZADO: { label: "Autorizado", tono: OK },
  PROCESADO: { label: "Procesado", tono: OK },
  EN_PROCESO: { label: "En proceso", tono: ESPERA },
  "EN PROCESO": { label: "En proceso", tono: ESPERA },
  PPR: { label: "En proceso", tono: ESPERA },
  TIMEOUT_SRI: { label: "Sin respuesta del SRI", tono: ESPERA },
  PENDIENTE: { label: "Pendiente", tono: ESPERA },
  FIRMADO: { label: "Firmado", tono: ESPERA },
  ENVIADO: { label: "Enviado", tono: ESPERA },
  NO_AUTORIZADO: { label: "No autorizado", tono: RECHAZO },
  "NO AUTORIZADO": { label: "No autorizado", tono: RECHAZO },
  RECHAZADO: { label: "Rechazado", tono: RECHAZO },
  RECHAZADA: { label: "Rechazado", tono: RECHAZO },
  DEVUELTA: { label: "Devuelto", tono: RECHAZO },
  DOCUMENTO_INVALIDO: { label: "Documento inválido", tono: RECHAZO },
  ERROR: { label: "Error de envío", tono: ESPERA },
  DUPLICADO: { label: "Duplicado", tono: NEUTRO },
  ANULADO: { label: "Anulado", tono: NEUTRO },
}

export function statusLabel(estado: string): string {
  return ESTADOS[estado]?.label ?? estado
}

function StatusBadge({ estado, className }: { estado: string; className?: string }) {
  const { className: colores, icon: Icon } = ESTADOS[estado]?.tono ?? NEUTRO
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] leading-[1.35] font-semibold whitespace-nowrap",
        colores,
        className
      )}
    >
      <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2} />
      {statusLabel(estado)}
    </span>
  )
}

export { StatusBadge }
